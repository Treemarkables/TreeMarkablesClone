/**
 * Treemarkables marketing tags.
 *
 * GOOGLE_ADS_ID is the only place the Google Ads account is set. Jullian is
 * still confirming AW-607851664 is the Treemarkables account. Change it here
 * and the marketing HTML snippet and the form events follow.
 *
 * There is no quote-form conversion label in the account snippet that was
 * already on the site. Form success sends a GA4 generate_lead event and the
 * same event to the Ads tag, so it can be imported or counted as an event
 * conversion. Phone clicks use the existing click-to-call label.
 */

export const GA4_MEASUREMENT_ID = "G-VK3PPB6SFW";

export const GOOGLE_ADS_ID = "AW-607851664";

/**
 * Meta Pixel "Retargeting website traffic" for the Treemarkables Business
 * Portfolio ad account 3005319772869732. Override with META_PIXEL_ID or
 * VITE_META_PIXEL_ID when injecting the marketing HTML snippet.
 */
export const DEFAULT_META_PIXEL_ID = "1982874188880996";

const META_PIXEL_ID_PATTERN = /^\d{5,20}$/;

export function resolveMetaPixelId(raw?: string | null): string {
  const value = (raw || "").trim();
  if (META_PIXEL_ID_PATTERN.test(value)) return value;
  return DEFAULT_META_PIXEL_ID;
}

/** Existing "Click to call" conversion on that Ads account. */
export const GOOGLE_ADS_CLICK_TO_CALL_LABEL = "ohyNCIf4spwbEJCp7KEC";

/**
 * Optional quote-form conversion label (the part after the slash).
 * Leave blank until that conversion action exists in Google Ads.
 */
export const GOOGLE_ADS_LEAD_LABEL = "";

export function googleAdsClickToCallSendTo(): string {
  return `${GOOGLE_ADS_ID}/${GOOGLE_ADS_CLICK_TO_CALL_LABEL}`;
}

export function googleAdsLeadSendTo(): string | null {
  const label = GOOGLE_ADS_LEAD_LABEL.trim();
  if (!label) return null;
  return `${GOOGLE_ADS_ID}/${label}`;
}

/**
 * Inline snippet for Treemarkables marketing HTML only.
 * Loads GA4 and the Ads tag. Injected only on marketing HTML, not on Inflow
 * app routes. Records a phone click from every tel: link, including the
 * prerender, which has no React onClick.
 */
export function treemarkablesAdsSnippet(): string {
  const adsId = GOOGLE_ADS_ID;
  const ga4Id = GA4_MEASUREMENT_ID;
  const clickSendTo = googleAdsClickToCallSendTo();
  return `<script async src="https://www.googletagmanager.com/gtag/js?id=${ga4Id}"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
    gtag('js', new Date());
    gtag('config', '${ga4Id}');
    gtag('config', '${adsId}');
    window.__tmReportPhone = function(url) {
      var now = Date.now();
      if (window.__tmPhoneAt && now - window.__tmPhoneAt < 1500) return false;
      window.__tmPhoneAt = now;
      var link = typeof url === 'string' ? url : '';
      gtag('event', 'phone_click', {
        send_to: '${ga4Id}',
        link_url: link,
        event_category: 'Contact',
        event_label: 'Phone Number Click'
      });
      gtag('event', 'conversion', {
        send_to: '${clickSendTo}',
        value: 1.0,
        currency: 'NZD'
      });
      return false;
    };
    document.addEventListener('click', function (event) {
      var node = event.target;
      while (node && node !== document) {
        if (node.tagName === 'A') {
          var href = node.getAttribute('href') || '';
          if (href.indexOf('tel:') === 0 && window.__tmReportPhone) window.__tmReportPhone(href);
          return;
        }
        node = node.parentNode;
      }
    }, true);
  </script>`;
}

/**
 * Standard Meta Pixel base code for Treemarkables marketing HTML only.
 * Fires PageView on first load. Client-side route changes send later
 * PageView events from MetaPixelRouteTracker.
 */
export function treemarkablesMetaPixelSnippet(pixelId: string = DEFAULT_META_PIXEL_ID): string {
  const id = resolveMetaPixelId(pixelId);
  return `<!-- Meta Pixel Code -->
  <script>
    !function(f,b,e,v,n,t,s)
    {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};
    if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
    n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t,s)}(window, document,'script',
    'https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', '${id}');
    fbq('track', 'PageView');
  </script>
  <noscript><img height="1" width="1" style="display:none"
    src="https://www.facebook.com/tr?id=${id}&ev=PageView&noscript=1"
  /></noscript>
  <!-- End Meta Pixel Code -->`;
}
