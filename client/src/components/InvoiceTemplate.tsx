import { useState, forwardRef } from 'react';
import { orgOnlyBillingName } from "@shared/orgOnlyBilling";
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { resolveInvoiceTemplateDates } from '@shared/dateUtils';
import { invoiceMoneyTotals, invoiceSubtotalExGst, lineExGst, resolveInvoiceLine } from '@shared/invoiceDiscount';
import { StruckPrice } from '@/components/StruckPrice';
import { Download, Mail, Copy, CreditCard, MessageSquare } from 'lucide-react';
import type { DocumentTemplate, Customer, InvoiceSectionConfig, DocumentBlock } from '@shared/schema';
import { LinkifiedText } from '@/utils/linkify';
import { resolveCompanyInfo } from '@shared/documentBlockDefaults';
import { renderDocumentBlock, type DocumentRenderContext } from '@/components/DocumentBlockRenderer';

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat('en-NZ', { style: 'currency', currency: 'NZD' }).format(amount);

const DEFAULT_SECTION_ORDER = [
  'header', 'billTo', 'description', 'lineItems', 'totals', 'payment', 'footer'
];

interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  unit?: string;
  category?: string;
  taxable?: boolean;
  rate?: number;
  amount?: number;
  discountPercent?: number;
}

interface Invoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  amount: number | string;
  status: 'draft' | 'sent' | 'viewed' | 'paid' | 'overdue' | 'cancelled';
  dueDate: string;
  issueDate: string;
  paymentTerms?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  paidDate?: string;
  paidAmount?: number;
  discountAmount?: string | number | null;
  discountType?: string | null;
  discountValue?: string | number | null;
  // The builder preview passes the job alongside the invoice. These are not
  // read off `invoice` itself; they are here so that object type-checks.
  jobId?: string;
  address?: string;
  items?: unknown;
  customer?: unknown;
  job?: unknown;
}

interface InvoiceTemplateProps {
  template: DocumentTemplate;
  invoice: Invoice & { contactName?: string };
  customer?: Customer;
  lineItems?: InvoiceLineItem[];
  description?: string;
  photos?: any[];
  className?: string;
  showActions?: boolean;
  jobAddress?: string;
  contactName?: string;
  // Email of the invoice recipient. The Bill To block used to show only the
  // customer org's email, which is wrong for multi-contact orgs where the
  // invoice goes to a specific person — pass this to show their address.
  contactEmail?: string;
  billingName?: string;
  jobNumber?: number;
  sectionConfig?: InvoiceSectionConfig[];
  blockConfig?: DocumentBlock[];
  onEmail?: () => void;
  onSms?: () => void;
  onDownload?: () => void;
  onCopy?: () => void;
  onAddPayment?: () => void;
}

export const InvoiceTemplate = forwardRef<HTMLDivElement, InvoiceTemplateProps>(({
  template,
  invoice,
  customer,
  lineItems = [],
  description,
  photos = [],
  className = '',
  showActions = false,
  jobAddress,
  contactName,
  contactEmail,
  billingName,
  jobNumber,
  sectionConfig,
  blockConfig,
  onEmail,
  onSms,
  onDownload,
  onCopy,
  onAddPayment
}, ref) => {
  // Use contact name from prop, invoice, or empty string
  const displayContactName = contactName || invoice.contactName || '';
  // Treat the contact-name override as the billing name when no separate billing name is set,
  // so per-invoice "Billing Name" edits surface as the primary Bill To line instead of "c/o ...".
  // Org-only customers (e.g. Gisborne District Council): Bill To is always the
  // organisation and no "c/o <person>" line is shown.
  const forcedOrgName = orgOnlyBillingName(customer, { name: billingName }, { name: displayContactName });
  const effectiveBillingName = forcedOrgName || billingName
    || (displayContactName && displayContactName !== customer?.name ? displayContactName : '');
  const [isLoading, setIsLoading] = useState(false);

  // Shared company info contract — resolves camelCase template fields + defaults.
  // Same resolveCompanyInfo function used by the server PDF generator (shared/documentBlockDefaults.ts).
  const co = resolveCompanyInfo(template as unknown as Record<string, unknown>);

  // When blockConfig is provided, use it as the rendering source (new block-based renderer)
  // Otherwise fall back to legacy sectionConfig/DEFAULT_SECTION_ORDER
  const activeBlocks: DocumentBlock[] | null = blockConfig && blockConfig.length > 0
    ? [...blockConfig].sort((a, b) => a.order - b.order)
    : null;

  // Build an ordered list of section IDs that are visible (legacy path)
  const orderedVisibleIds: string[] = sectionConfig
    ? sectionConfig.filter(s => s.visible).map(s => s.id)
    : DEFAULT_SECTION_ORDER;

  // Build a label lookup so custom section names appear on the invoice
  const sectionLabel: Record<string, string> = {
    billTo: "Bill To",
    description: "Description",
    lineItems: "Services & Pricing",
    payment: "Payment Information",
  };
  if (sectionConfig) {
    sectionConfig.forEach(s => { sectionLabel[s.id] = s.label; });
  }

  // Calculate totals. Line amounts are ex GST. A column discount is applied
  // after the lines; GST is 15% of what's left.
  const money = invoiceMoneyTotals({
    items: lineItems,
    discountType: invoice.discountType,
    discountValue: invoice.discountValue,
    discountAmount: invoice.discountAmount,
    amount: invoice.amount,
  });
  const showInvoiceDiscount = money.discountDollars > 0.004;
  const hasLineDiscount = lineItems.some((item) => lineExGst(item).percent > 0);
  const hasLineItems = lineItems.length > 0 && (
    money.subtotalExGst > 0.004 || hasLineDiscount || showInvoiceDiscount
  );
  const payable = invoiceSubtotalExGst({
    items: lineItems,
    discountType: invoice.discountType,
    discountValue: invoice.discountValue,
    discountAmount: invoice.discountAmount,
    amount: invoice.amount,
  });
  const subtotal = showInvoiceDiscount ? money.subtotalExGst : payable;
  const gstAmount = Math.round(payable * 0.15 * 100) / 100;
  const totalAmount = Math.round((payable + gstAmount) * 100) / 100;

  // Missing issue date → now. Missing due date → issue date + 7 local days.
  const { issueDate, dueDate } = resolveInvoiceTemplateDates(invoice);

  // Render blocks (new block-based path) — uses shared renderDocumentBlock from DocumentBlockRenderer
  const blockCtx: DocumentRenderContext = {
    invoiceNumber: invoice.invoiceNumber,
    issueDate,
    dueDate,
    billingName: effectiveBillingName || customer?.name || 'Customer',
    displayContactName: forcedOrgName ? undefined : (displayContactName || undefined),
    jobAddress: jobAddress || undefined,
    customerAddress: customer?.address || undefined,
    customerEmail: contactEmail || customer?.email || undefined,
    description: description || invoice.notes || undefined,
    lineItems,
    hasLineItems,
    subtotal,
    gstAmount,
    totalAmount,
    discountAmount: showInvoiceDiscount ? money.discountDollars : undefined,
    discountLabel: showInvoiceDiscount ? money.discountLabel : undefined,
    discountedSubtotal: showInvoiceDiscount ? payable : undefined,
    jobNumber: jobNumber || undefined,
  };

  const renderedBlocks: JSX.Element[] | null = activeBlocks
    ? activeBlocks.filter(b => b.visible)
        .map(block => renderDocumentBlock(block, template, blockCtx, co))
        .filter((el): el is JSX.Element => el !== null)
    : null;

  return (
    <div ref={ref} className={`w-full max-w-full sm:max-w-4xl mx-auto bg-white ${className}`}>
      {/* Action Bar */}
      {showActions && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6 p-4 bg-gray-50 rounded-lg">
          <div className="flex items-center gap-3">
            <div>
              <h3 className="font-semibold text-gray-900">Invoice #{invoice.invoiceNumber}</h3>
              <p className="text-sm text-gray-600">Using template: {template.name}</p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            {onCopy && (
              <Button variant="outline" size="sm" onClick={onCopy} data-testid="button-copy-invoice">
                <Copy className="w-4 h-4 mr-2" />
                Copy
              </Button>
            )}
            {onAddPayment && invoice.status !== 'paid' && (
              <Button variant="outline" size="sm" onClick={onAddPayment} data-testid="button-add-payment">
                <CreditCard className="w-4 h-4 mr-2" />
                Add Payment
              </Button>
            )}
            {onEmail && (
              <Button variant="outline" size="sm" onClick={onEmail} data-testid="button-email-invoice">
                <Mail className="w-4 h-4 mr-2" />
                Email
              </Button>
            )}
            {onSms && (
              <Button variant="outline" size="sm" onClick={onSms} data-testid="button-sms-invoice">
                <MessageSquare className="w-4 h-4 mr-2" />
                SMS
              </Button>
            )}
            {onDownload && (
              <Button variant="outline" size="sm" onClick={onDownload} data-testid="button-download-invoice">
                <Download className="w-4 h-4 mr-2" />
                PDF
              </Button>
            )}
          </div>
        </div>
      )}

      <Card className="shadow-lg overflow-hidden">
        <CardContent className="p-3 sm:p-4">
          {renderedBlocks ?? (
          /* ─── Legacy section-based rendering (fallback) ─── */
          orderedVisibleIds.map(sectionId => {
            switch (sectionId) {
              case 'header': {
                const hdrBg = (template as { headerColor?: string }).headerColor || "#ffffff";
                const isLight = (() => {
                  const hex = hdrBg.replace("#", "");
                  const r = parseInt(hex.substring(0,2),16);
                  const g = parseInt(hex.substring(2,4),16);
                  const b = parseInt(hex.substring(4,6),16);
                  return (r*299 + g*587 + b*114) / 1000 > 128;
                })();
                const textPrimary = isLight ? "#000000" : "#ffffff";
                const textSecondary = isLight ? "#4b5563" : "#d1d5db";
                return (
                  <div
                    key="header"
                    className="mb-8 rounded-sm overflow-hidden"
                    style={{ backgroundColor: hdrBg, height: 80 }}
                  >
                    <div className="h-full px-4 flex items-center">
                    {template.logoAlignment === "center" ? (
                      <div className="w-full flex items-center justify-center gap-3 text-center">
                        <img
                          src={template.logoUrl || "/treemarkables-logo.webp"}
                          alt={template.companyName || "Treemarkables"}
                          style={{ height: `${template.logoSize ?? 40}px` }}
                          className="w-auto object-contain flex-shrink-0"
                        />
                        <div>
                          <h1 className="text-base font-bold" style={{ color: textPrimary }}>Invoice #{invoice.invoiceNumber}</h1>
                          <p className="text-xs mt-1" style={{ color: textSecondary }}>
                            {effectiveBillingName || customer?.name || 'Customer'} - {format(issueDate, 'dd/MM/yyyy')}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className={`w-full flex items-center justify-between gap-3 ${template.logoAlignment === "right" ? "flex-row-reverse" : "flex-row"}`}>
                        <div className="flex-shrink-0">
                          <img
                            src={template.logoUrl || "/treemarkables-logo.webp"}
                            alt={template.companyName || "Treemarkables"}
                            style={{ height: `${template.logoSize ?? 40}px` }}
                            className="w-auto object-contain"
                          />
                        </div>
                        <div className={`flex-1 ${template.logoAlignment === "right" ? "text-left" : "text-right"}`}>
                          <h1 className="text-base font-bold" style={{ color: textPrimary }}>Invoice #{invoice.invoiceNumber}</h1>
                          <p className="text-xs mt-1" style={{ color: textSecondary }}>
                            {effectiveBillingName || customer?.name || 'Customer'} - {format(issueDate, 'dd/MM/yyyy')}
                          </p>
                        </div>
                      </div>
                    )}
                    </div>
                  </div>
                );
              }

              case 'billTo':
                return (
                  <div key="billTo" className="mb-4">
                    <h2 className="text-xs font-semibold text-black mb-2">{sectionLabel['billTo']}</h2>
                    <div>
                      <p className="font-semibold text-black text-xs mb-1" data-testid="text-customer-name">
                        {effectiveBillingName || customer?.name || 'Customer'}
                      </p>
                      {(jobAddress || customer?.address) && (
                        <p className="text-xs text-gray-600 mb-1">{jobAddress || customer?.address}</p>
                      )}
                      {!effectiveBillingName && displayContactName && displayContactName !== customer?.name && (
                        <p className="text-xs text-gray-600 mb-1">
                          <span className="mr-1">c/o</span>{displayContactName}
                        </p>
                      )}
                      {(contactEmail || customer?.email) && (
                        <p className="text-xs text-gray-600">
                          <span className="mr-1">✉</span>{contactEmail || customer?.email}
                        </p>
                      )}
                    </div>
                  </div>
                );

              case 'description':
                if (!description && !invoice.notes) return null;
                return (
                  <div key="description" className="mb-4">
                    <h2 className="text-xs font-semibold text-black mb-2">{sectionLabel['description']}</h2>
                    <div className="text-xs text-gray-700 whitespace-pre-wrap" data-testid="text-invoice-description">
                      <LinkifiedText text={description || invoice.notes || ''} />
                    </div>
                  </div>
                );

              case 'lineItems':
                if (!hasLineItems) return null;
                return (
                  <div key="lineItems" className="mb-4">
                    <h2 className="text-xs font-semibold text-black mb-2">{sectionLabel['lineItems']}</h2>
                    <div className="w-full overflow-x-auto">
                      <table className="w-full border-collapse border border-gray-200 rounded-lg overflow-hidden">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="border border-gray-200 px-2 py-2 text-left text-xs font-semibold text-gray-900">Service</th>
                            <th className="border border-gray-200 px-2 py-2 text-center text-xs font-semibold text-gray-900 w-16">Qty</th>
                            <th className="border border-gray-200 px-2 py-2 text-right text-xs font-semibold text-gray-900 w-20">Rate</th>
                            <th className="border border-gray-200 px-2 py-2 text-right text-xs font-semibold text-gray-900 w-20">Price</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lineItems.map((item, index) => {
                            const qty = resolveInvoiceLine(item).quantity;
                            const pair = lineExGst(item);
                            const safeQty = qty > 0 ? qty : 1;
                            const unitCurrent = pair.percent > 0 ? pair.discounted / safeQty : (pair.original / safeQty || 0);
                            const unitOriginal = pair.percent > 0 ? pair.original / safeQty : unitCurrent;
                            return (
                              <tr key={item.id} className="even:bg-gray-50" data-testid={`row-line-item-${index}`}>
                                <td className="border border-gray-200 px-2 py-2 text-xs text-gray-900">
                                  <LinkifiedText text={item.description} />
                                </td>
                                <td className="border border-gray-200 px-2 py-2 text-xs text-center text-gray-900">{qty}</td>
                                <td className="border border-gray-200 px-2 py-2 text-xs text-right text-gray-900">
                                  <StruckPrice original={unitOriginal} current={unitCurrent} format={formatCurrency} />
                                </td>
                                <td className="border border-gray-200 px-2 py-2 text-xs text-right font-medium text-gray-900">
                                  <StruckPrice
                                    original={pair.percent > 0 ? pair.original : pair.discounted}
                                    current={pair.discounted}
                                    format={formatCurrency}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );

              case 'totals':
                return (
                  <div key="totals" className="pt-3 border-t border-gray-200">
                    <div className="flex justify-end">
                      <div className="w-full max-w-sm space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-gray-600">Subtotal (excl GST):</span>
                          <span className="text-black" data-testid="text-subtotal">{formatCurrency(subtotal)}</span>
                        </div>
                        {showInvoiceDiscount && (
                          <>
                            <div className="flex justify-between text-xs" data-testid="row-invoice-discount">
                              <span className="text-gray-600">{money.discountLabel}:</span>
                              <span className="text-black">{formatCurrency(-money.discountDollars)}</span>
                            </div>
                            <div className="flex justify-between text-xs">
                              <span className="text-gray-600">Discounted subtotal:</span>
                              <span className="text-black">{formatCurrency(payable)}</span>
                            </div>
                          </>
                        )}
                        <div className="flex justify-between text-xs border-b border-gray-200 pb-1">
                          <span className="text-gray-600">GST (15%):</span>
                          <span className="text-black" data-testid="text-gst-amount">{formatCurrency(gstAmount)}</span>
                        </div>
                        <div className="flex justify-between pt-2">
                          <span className="text-sm font-bold text-black">Total Amount:</span>
                          <span className="text-sm font-bold text-black" data-testid="text-total-amount">{formatCurrency(totalAmount)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );

              case 'payment':
                return (
                  <div key="payment" className="mt-3 p-3 bg-gray-50 border border-gray-200 rounded-lg">
                    <h3 className="text-xs font-semibold text-black mb-2">{sectionLabel['payment']}</h3>
                    <div className="text-xs text-gray-600 space-y-1">
                      <p><span className="font-medium text-black">Due Date:</span> {format(dueDate, 'dd MMM yyyy')}</p>
                      <p><span className="font-medium text-black">Bank:</span> ANZ</p>
                      <p><span className="font-medium text-black">Account Number:</span> 06 0637 0768850 00</p>
                      <p><span className="font-medium text-black">Account Name:</span> {template.companyName || 'Treemarkables LTD'}</p>
                      {template.paymentTerms && (
                        <p><span className="font-medium text-black">Terms:</span> {template.paymentTerms}</p>
                      )}
                    </div>
                  </div>
                );

              case 'footer':
                return (
                  <div key="footer" className="mt-4 pt-3 border-t border-gray-200 text-center">
                    <p className="text-xs text-gray-500 break-words">
                      {template.companyName || 'Treemarkables LTD'}
                      {co.address ? ` | ${co.address.replace(/\n/g, ', ')}` : ''}
                      {template.companyPhone ? ` | Phone: ${template.companyPhone}` : ' | Phone: 027 216 6882'}
                      {template.companyEmail ? ` | Email: ${template.companyEmail}` : ' | Email: quotes@treemarkables.nz'}
                    </p>
                    <p className="text-xs text-gray-500 mt-1">
                      {template.gstNumber ? `GST Number: ${template.gstNumber}` : 'GST Number: 131-047-592'}
                      {template.paymentTerms ? ` · ${template.paymentTerms}` : ' · Payment terms: 7 days'}
                    </p>
                  </div>
                );

              default:
                return null;
            }
          }))}
        </CardContent>
      </Card>
    </div>
  );
});

InvoiceTemplate.displayName = 'InvoiceTemplate';

export default InvoiceTemplate;
