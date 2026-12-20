import { google } from 'googleapis';

let connectionSettings: any;

// Module-level cache for the direct-OAuth path. Refresh token lives in env;
// access tokens are short-lived (~1 h) so we cache and refresh on demand.
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;

async function getAccessToken() {
  // Direct Google OAuth path (Digital Ocean / non-Replit envs).
  // Requires a one-time OAuth consent flow to mint the refresh token, which is
  // then stored in GOOGLE_CALENDAR_REFRESH_TOKEN. See MIGRATION_PLAN.md A2.
  const directClientId = process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const directClientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const directRefreshToken = process.env.GOOGLE_CALENDAR_REFRESH_TOKEN;
  if (directClientId && directClientSecret && directRefreshToken) {
    if (cachedAccessToken && cachedAccessTokenExpiresAt > Date.now() + 60_000) {
      return cachedAccessToken;
    }
    const oauth2Client = new google.auth.OAuth2(directClientId, directClientSecret);
    oauth2Client.setCredentials({ refresh_token: directRefreshToken });
    const { credentials } = await oauth2Client.refreshAccessToken();
    if (!credentials.access_token) {
      throw new Error('Google Calendar: refreshAccessToken returned no access_token');
    }
    cachedAccessToken = credentials.access_token;
    cachedAccessTokenExpiresAt = credentials.expiry_date ?? Date.now() + 50 * 60 * 1000;
    return cachedAccessToken;
  }

  // Replit Connectors path (legacy — removed in Phase 5).
  if (connectionSettings && connectionSettings.settings.expires_at && new Date(connectionSettings.settings.expires_at).getTime() > Date.now()) {
    return connectionSettings.settings.access_token;
  }

  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? 'repl ' + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
    ? 'depl ' + process.env.WEB_REPL_RENEWAL
    : null;

  if (!xReplitToken) {
    throw new Error('X_REPLIT_TOKEN not found for repl/depl');
  }

  connectionSettings = await fetch(
    'https://' + hostname + '/api/v2/connection?include_secrets=true&connector_names=google-calendar',
    {
      headers: {
        'Accept': 'application/json',
        'X_REPLIT_TOKEN': xReplitToken
      }
    }
  ).then(res => res.json()).then(data => data.items?.[0]);

  const accessToken = connectionSettings?.settings?.access_token || connectionSettings.settings?.oauth?.credentials?.access_token;

  if (!connectionSettings || !accessToken) {
    throw new Error('Google Calendar not connected');
  }
  return accessToken;
}

// WARNING: Never cache this client.
// Access tokens expire, so a new client must be created each time.
// Always call this function again to get a fresh client.
async function getUncachableGoogleCalendarClient() {
  const accessToken = await getAccessToken();

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({
    access_token: accessToken
  });

  return google.calendar({ version: 'v3', auth: oauth2Client });
}

// Only jobs in the quoting pipeline sync to the owner's personal Google
// Calendar. The on-site quote visit is booked while the job is still 'lead';
// 'quote' covers any follow-up visit after the proposal is sent. Crew work
// (work_order), completed, unsuccessful and mulch jobs deliberately do NOT
// sync — the personal calendar is for quotes only. See syncJobToCalendar.
export const CALENDAR_SYNCABLE_JOB_STATUSES = new Set(['lead', 'quote']);

interface CalendarEventData {
  summary: string;
  description?: string;
  location?: string;
  startTime: Date;
  endTime: Date;
  attendees?: string[];
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;   // ISO UTC
  end: string;     // ISO UTC
  htmlLink?: string;
  location?: string;
}

class GoogleCalendarService {
  
  // Create a calendar event
  async createEvent(eventData: CalendarEventData): Promise<string | null> {
    try {
      const calendar = await getUncachableGoogleCalendarClient();
      
      const event = {
        summary: eventData.summary,
        description: eventData.description || '',
        location: eventData.location || '',
        start: {
          dateTime: eventData.startTime.toISOString(),
          timeZone: 'Pacific/Auckland',
        },
        end: {
          dateTime: eventData.endTime.toISOString(),
          timeZone: 'Pacific/Auckland',
        },
        attendees: eventData.attendees?.map(email => ({ email })) || [],
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'email', minutes: 24 * 60 }, // 1 day before
            { method: 'popup', minutes: 30 }, // 30 minutes before
          ],
        },
      };

      const response = await calendar.events.insert({
        calendarId: 'primary',
        requestBody: event,
      });

      console.log(`✅ Google Calendar event created: ${response.data.htmlLink}`);
      return response.data.id || null;
    } catch (error) {
      console.error('Error creating Google Calendar event:', error);
      return null;
    }
  }

  // Update a calendar event
  async updateEvent(eventId: string, eventData: Partial<CalendarEventData>): Promise<boolean> {
    try {
      const calendar = await getUncachableGoogleCalendarClient();
      
      const updateData: any = {};
      
      if (eventData.summary) updateData.summary = eventData.summary;
      if (eventData.description) updateData.description = eventData.description;
      if (eventData.location) updateData.location = eventData.location;
      if (eventData.startTime) {
        updateData.start = {
          dateTime: eventData.startTime.toISOString(),
          timeZone: 'Pacific/Auckland',
        };
      }
      if (eventData.endTime) {
        updateData.end = {
          dateTime: eventData.endTime.toISOString(),
          timeZone: 'Pacific/Auckland',
        };
      }
      if (eventData.attendees) {
        updateData.attendees = eventData.attendees.map(email => ({ email }));
      }

      await calendar.events.patch({
        calendarId: 'primary',
        eventId: eventId,
        requestBody: updateData,
      });

      console.log(`✅ Google Calendar event updated: ${eventId}`);
      return true;
    } catch (error) {
      console.error('Error updating Google Calendar event:', error);
      return false;
    }
  }

  // Delete a calendar event
  async deleteEvent(eventId: string): Promise<boolean> {
    try {
      const calendar = await getUncachableGoogleCalendarClient();
      
      await calendar.events.delete({
        calendarId: 'primary',
        eventId: eventId,
      });

      console.log(`✅ Google Calendar event deleted: ${eventId}`);
      return true;
    } catch (error) {
      console.error('Error deleting Google Calendar event:', error);
      return false;
    }
  }

  // Sync a job to Google Calendar
  async syncJobToCalendar(job: any, staffAssignments?: any[]): Promise<string | null> {
    try {
      if (!job.scheduledDate || !staffAssignments || staffAssignments.length === 0) {
        return null;
      }

      // Personal calendar is for quotes only — skip crew/work-order jobs etc.
      if (!CALENDAR_SYNCABLE_JOB_STATUSES.has(job.status)) {
        console.log(`⏭️  Skipping Google Calendar sync for job ${job.jobNumber || job.id} (status '${job.status}' is not a quote stage)`);
        return null;
      }

      // Get staff emails for attendees
      const attendees: string[] = [];
      
      const customerName = job.customerName || 'N/A';
      const jobLabel = job.jobNumber ? `#${job.jobNumber}` : '';
      const summary = `🌳 ${customerName}${jobLabel ? ` - ${jobLabel}` : ''}`;
      const description = `
Job #${job.jobNumber || 'N/A'}
Customer: ${job.customerName || 'N/A'}
${job.description ? '\n' + job.description : ''}
${job.notes ? '\nNotes: ' + job.notes : ''}

View in Treemarkables Dashboard
      `.trim();

      const location = job.address || '';
      const startTime = new Date(staffAssignments[0].startTime);
      const endTime = new Date(staffAssignments[0].endTime);

      const googleEventId = await this.createEvent({
        summary,
        description,
        location,
        startTime,
        endTime,
        attendees,
      });

      return googleEventId;
    } catch (error) {
      console.error('Error syncing job to Google Calendar:', error);
      return null;
    }
  }

  // Free/busy intervals on the connected calendar. Throws on failure so the
  // caller can distinguish "not connected" from an empty diary.
  async freeBusy(startIso: string, endIso: string, calendarId = "primary"): Promise<Array<{ start: string; end: string }>> {
    const calendar = await getUncachableGoogleCalendarClient();
    const response = await calendar.freebusy.query({
      requestBody: {
        timeMin: startIso,
        timeMax: endIso,
        items: [{ id: calendarId }],
      },
    });
    const busy = response.data.calendars?.[calendarId]?.busy ?? [];
    return busy
      .filter((block) => block.start && block.end)
      .map((block) => ({
        start: new Date(block.start as string).toISOString(),
        end: new Date(block.end as string).toISOString(),
      }));
  }

  // List events from the user's primary calendar between two ISO timestamps.
  // Throws on failure so the caller can distinguish "not connected" from upstream errors.
  // Skips all-day events since the availability UI reasons in hourly slots.
  async listEvents(startIso: string, endIso: string): Promise<CalendarEventSummary[]> {
    const calendar = await getUncachableGoogleCalendarClient();

    const response = await calendar.events.list({
      calendarId: 'primary',
      timeMin: startIso,
      timeMax: endIso,
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 250,
    });

    const items = response.data.items ?? [];
    const events: CalendarEventSummary[] = [];
    for (const item of items) {
      // Skip all-day events — they only expose `date`, not `dateTime`.
      const startDateTime = item.start?.dateTime;
      const endDateTime = item.end?.dateTime;
      if (!startDateTime || !endDateTime || !item.id) continue;
      events.push({
        id: item.id,
        summary: item.summary || '(no title)',
        start: new Date(startDateTime).toISOString(),
        end: new Date(endDateTime).toISOString(),
        htmlLink: item.htmlLink ?? undefined,
        location: item.location ?? undefined,
      });
    }
    return events;
  }

  // List ALL events on the primary calendar in a range, paging past the
  // 250-per-page API cap. Unlike listEvents() this keeps all-day events and
  // returns every event — used by the one-off job-event cleanup which needs
  // the full set, not just hourly slots. Throws on failure.
  async listAllEvents(startIso: string, endIso: string): Promise<CalendarEventSummary[]> {
    const calendar = await getUncachableGoogleCalendarClient();
    const events: CalendarEventSummary[] = [];
    let pageToken: string | undefined = undefined;
    do {
      const response: any = await calendar.events.list({
        calendarId: 'primary',
        timeMin: startIso,
        timeMax: endIso,
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 250,
        pageToken,
      });
      const items = response.data.items ?? [];
      for (const item of items) {
        if (!item.id) continue;
        const start = item.start?.dateTime || item.start?.date || '';
        const end = item.end?.dateTime || item.end?.date || '';
        events.push({
          id: item.id,
          summary: item.summary || '(no title)',
          start,
          end,
          htmlLink: item.htmlLink ?? undefined,
          location: item.location ?? undefined,
        });
      }
      pageToken = response.data.nextPageToken ?? undefined;
    } while (pageToken);
    return events;
  }

  // Sync a schedule event to Google Calendar
  async syncScheduleEventToCalendar(scheduleEvent: any): Promise<string | null> {
    try {
      const summary = scheduleEvent.title;
      const description = scheduleEvent.description || '';
      const location = scheduleEvent.location || scheduleEvent.address || '';
      const startTime = new Date(scheduleEvent.startDate);
      const endTime = new Date(scheduleEvent.endDate);

      const googleEventId = await this.createEvent({
        summary,
        description,
        location,
        startTime,
        endTime,
      });

      return googleEventId;
    } catch (error) {
      console.error('Error syncing schedule event to Google Calendar:', error);
      return null;
    }
  }
}

export const googleCalendarService = new GoogleCalendarService();
