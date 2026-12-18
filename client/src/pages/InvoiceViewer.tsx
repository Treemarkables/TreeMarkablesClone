import { useQuery } from "@tanstack/react-query";
import { useParams } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Download, Loader2, Mail, Printer, Receipt, AlertCircle } from "lucide-react";
import { Link } from "wouter";
import { usePrintInvoice } from "@/hooks/usePrintInvoice";
import { composeCustomerAddress } from "@shared/customerAddress";
import { customerFacingInvoiceDescription } from "@/lib/invoiceJobDescription";
import { jobShowsPaidBadge } from "@shared/jobPaymentDisplay";
import { invoiceMoneyTotals, invoiceSubtotalExGst, lineExGst, resolveInvoiceLine } from "@shared/invoiceDiscount";
import { PaidStatusBadge } from "@/components/PaidStatusBadge";
import { StruckPrice } from "@/components/StruckPrice";

interface InvoiceViewerProps {}

export default function InvoiceViewer({}: InvoiceViewerProps) {
  const { invoiceId } = useParams();

  // Fetch invoice data with embedded customer and job data (optimized - single API call)
  const { data: invoiceResponse, isLoading: invoiceLoading } = useQuery({
    queryKey: [`/api/invoices/${invoiceId}`],
    enabled: !!invoiceId,
  });

  // Fetch default invoice template so the logo reflects whatever was uploaded
  // in Settings → Company (single source of truth across all surfaces).
  const { data: templateResponse } = useQuery({
    queryKey: ["/api/templates/default/invoice"],
  });
  const logoUrl = (templateResponse as { data?: { logoUrl?: string } } | undefined)?.data?.logoUrl || "/treemarkables-logo.png";
  const { printInvoiceById, printingId } = usePrintInvoice();

  if (invoiceLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading invoice...</p>
        </div>
      </div>
    );
  }

  if (!invoiceResponse?.success || !invoiceResponse?.data) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center">
            <h1 className="text-xl font-semibold text-gray-900 mb-2">Invoice Not Found</h1>
            <p className="text-gray-600 mb-4">
              The invoice you're looking for doesn't exist or may have been removed.
            </p>
            <Link href="/">
              <Button variant="outline">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Go Back
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const invoice = invoiceResponse.data;
  const customer = invoice.customer;
  const job = invoice.job;
  const invoiceDescriptionText = customerFacingInvoiceDescription({
    invoiceDescription: invoice.description,
    jobDescription: job?.description,
    notes: invoice.notes,
  });
  // Per-tenant identity from the server payload (scoped to the invoice's business).
  // Blank for an unconfigured business — never another business's contact/bank.
  const company = (invoice as any).company ?? {};

  // Calculate totals from line items (invoices use 'items', jobs use 'lineItems')
  const lineItems = invoice.items || invoice.lineItems || [];
  const money = invoiceMoneyTotals({ ...invoice, items: lineItems });
  const showInvoiceDiscount = money.discountDollars > 0.004;
  const hasLineDiscount = lineItems.some((item: any) => lineExGst(item).percent > 0);
  const lineItemTotal = lineItems.reduce((sum: number, item: any) => sum + lineExGst(item).discounted, 0);
  const hasLineItems = lineItems.length > 0 && (lineItemTotal > 0.004 || hasLineDiscount || showInvoiceDiscount);
  const payable = hasLineItems || showInvoiceDiscount
    ? invoiceSubtotalExGst({ ...invoice, items: lineItems })
    : (parseFloat(String(invoice.totalAmount || invoice.amount || 0)) || 0);
  const subtotal = showInvoiceDiscount ? money.subtotalExGst : payable;
  const gstAmount = Math.round(payable * 0.15 * 100) / 100;
  const totalAmount = Math.round((payable + gstAmount) * 100) / 100;

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-NZ', {
      style: 'currency',
      currency: 'NZD'
    }).format(amount);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'paid': return 'text-green-600';
      case 'overdue': return 'text-red-600';
      case 'sent': return 'text-blue-600';
      default: return 'text-orange-600';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'paid': return 'Paid';
      case 'overdue': return 'Overdue';
      case 'sent': return 'Sent';
      case 'draft': return 'Draft';
      default: return 'Pending';
    }
  };

  const invoiceIsPaid = jobShowsPaidBadge({
    invoiceStatuses: [invoice.status],
    xeroStatus: job?.xeroStatus,
    paidAmount: job?.paidAmount,
    totalIncludingGst: job?.totalIncludingGst,
    totalAmount: job?.totalAmount ?? job?.totalIncludingGst,
    exGstValue: invoice.amount,
  });
  const isOverdue = invoice.dueDate && new Date(invoice.dueDate) < new Date() && !invoiceIsPaid;

  return (
    <div className="min-h-screen bg-gray-50 w-full overflow-x-hidden">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 sm:px-4 py-4 sm:py-4 w-full">
        <div className="max-w-4xl mx-auto w-full">
          <div className="flex flex-col gap-3 sm:flex-row items-start sm:items-center justify-between">
            <div className="flex items-center gap-3">
              <Link href="/">
                <Button variant="outline" size="sm">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Back
                </Button>
              </Link>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-semibold text-gray-900">
                    Invoice #{invoice.invoiceNumber || invoice.id}
                  </h1>
                  {invoiceIsPaid && <PaidStatusBadge label="Paid" />}
                </div>
                <p className="text-sm text-gray-600">
                  {customer?.name || 'Customer'} - {new Date(invoice.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>
          
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" data-testid="button-email-invoice">
              <Mail className="w-4 h-4 mr-2" />
              Email
            </Button>
            <Button
              variant="outline"
              size="sm"
              data-testid="button-print-invoice"
              disabled={printingId === invoice.id}
              onClick={() => {
                void printInvoiceById(invoice.id, invoice.invoiceNumber);
              }}
            >
              {printingId === invoice.id ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : (
                <Printer className="w-4 h-4 mr-2" />
              )}
              Print
            </Button>
            <Button
              variant="outline"
              size="sm"
              data-testid="button-download-invoice"
              onClick={() => window.open(`/api/invoices/${invoice.id}/pdf`, '_blank', 'noopener')}
            >
              <Download className="w-4 h-4 mr-2" />
              Download PDF
            </Button>
          </div>
          </div>
        </div>
      </div>

      {/* Invoice Content */}
      <div className="max-w-4xl mx-auto py-4 sm:py-3 px-4 sm:px-4 w-full">
        <Card className="bg-white shadow-sm w-full">
          <CardContent className="p-4 sm:p-4">
            {/* Company Header */}
            <div className="text-center mb-3">
              <div className="flex justify-center mb-2">
                <img
                  src={logoUrl}
                  alt={company.name || "Invoice"}
                  className="h-20 object-contain"
                  onError={(e) => {
                    // If the company logo URL is dead (e.g. an older upload that
                    // got wiped before logos moved to GCS), gracefully fall back
                    // to the bundled default so we never render a broken image.
                    const img = e.currentTarget;
                    if (img.src.indexOf('/treemarkables-logo.png') === -1) {
                      img.src = '/treemarkables-logo.png';
                    }
                  }}
                />
              </div>
              {company.name ? (
                <p className="text-sm text-gray-600">{company.name}</p>
              ) : null}
              {[company.address, company.phone ? `Phone: ${company.phone}` : "", company.email ? `Email: ${company.email}` : ""].filter(Boolean).length ? (
                <p className="text-xs text-gray-500">
                  {[company.address, company.phone ? `Phone: ${company.phone}` : "", company.email ? `Email: ${company.email}` : ""].filter(Boolean).join(" | ")}
                </p>
              ) : null}
            </div>

            {/* Status Banner */}
            {invoiceIsPaid && (
              <div className="bg-green-100 border border-green-300 rounded-lg p-2 mb-3">
                <div className="flex items-center text-sm gap-2">
                  <Receipt className="w-4 h-4 text-green-600" />
                  <PaidStatusBadge label="Paid" />
                  <span className="text-green-800 font-medium">Payment received. Thank you.</span>
                </div>
              </div>
            )}

            {isOverdue && (
              <div className="bg-red-100 border border-red-300 rounded-lg p-2 mb-3">
                <div className="flex items-center text-sm">
                  <AlertCircle className="w-4 h-4 text-red-600 mr-2" />
                  <span className="text-red-800 font-medium">Payment Overdue - Please contact us</span>
                </div>
              </div>
            )}

            {/* Invoice Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <h3 className="text-base font-semibold text-gray-900 mb-2">Invoice Details</h3>
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Invoice Number:</span>
                    <span className="font-medium">{invoice.invoiceNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Invoice Date:</span>
                    <span className="font-medium">{new Date(invoice.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Due Date:</span>
                    <span className="font-medium">
                      {invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : 'On receipt'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Status:</span>
                    <span className={`font-medium ${invoiceIsPaid ? "text-green-600" : getStatusColor(invoice.status)}`}>
                      {invoiceIsPaid ? "Paid" : getStatusText(invoice.status)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <h3 className="text-base font-semibold text-gray-900 mb-2">Bill To</h3>
                <div className="space-y-1 text-sm">
                  <div>
                    <span className="text-gray-600">Name:</span>
                    <span className="font-medium ml-2">{customer?.name || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Email:</span>
                    <span className="font-medium ml-2">{customer?.email || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Phone:</span>
                    <span className="font-medium ml-2">{customer?.phone || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-gray-600">Address:</span>
                    <span className="font-medium ml-2">{composeCustomerAddress(customer) || invoice.address || job?.address || 'N/A'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Description — same order as the customer page and the PDF */}
            {invoiceDescriptionText && (
              <div className="mb-3">
                <h3 className="text-base font-semibold text-gray-900 mb-2">Description</h3>
                <div className="bg-gray-50 rounded-lg p-2">
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">{invoiceDescriptionText}</p>
                </div>
              </div>
            )}

            {/* Line Items - only show detailed table if we have meaningful line items */}
            {lineItems && lineItems.length > 0 && lineItems.some((item: any) => item.description && item.description !== 'Tree care' && item.description !== 'Tree Service') && (
              <div className="mb-3">
                <h3 className="text-base font-semibold text-gray-900 mb-2">Line Items</h3>
                <div className="w-full overflow-x-auto">
                  <table className="w-full border-collapse border border-gray-300 text-sm">
                    <thead>
                      <tr className="bg-gray-50">
                        <th className="border border-gray-300 px-2 py-1 text-left">Description</th>
                        <th className="border border-gray-300 px-2 py-1 text-center">Qty</th>
                        <th className="border border-gray-300 px-2 py-1 text-center hidden sm:table-cell">Unit</th>
                        <th className="border border-gray-300 px-2 py-1 text-right hidden sm:table-cell">Unit Price</th>
                        <th className="border border-gray-300 px-2 py-1 text-right">Total (inc GST)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lineItems.map((item: any, index: number) => {
                        const pair = lineExGst(item);
                        const qty = resolveInvoiceLine(item).quantity;
                        const safeQty = qty > 0 ? qty : 1;
                        const unitCurrent = pair.percent > 0 ? pair.discounted / safeQty : (pair.original / safeQty || 0);
                        const unitOriginal = pair.percent > 0 ? pair.original / safeQty : unitCurrent;
                        const description = item.description || invoiceDescriptionText || 'Tree Service';
                        return (
                          <tr key={index}>
                            <td className="border border-gray-300 px-2 py-1 break-words">{description}</td>
                            <td className="border border-gray-300 px-2 py-1 text-center">{qty}</td>
                            <td className="border border-gray-300 px-2 py-1 text-center hidden sm:table-cell">{item.unit || 'each'}</td>
                            <td className="border border-gray-300 px-2 py-1 text-right hidden sm:table-cell">
                              <StruckPrice original={unitOriginal} current={unitCurrent} format={formatCurrency} />
                            </td>
                            <td className="border border-gray-300 px-2 py-1 text-right">
                              <StruckPrice
                                original={pair.percent > 0 ? pair.original * 1.15 : pair.discounted * 1.15}
                                current={pair.discounted * 1.15}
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
            )}

            {/* Sections (photos + narrative) — populated by the InvoiceBuilder's
                "Sections & Photos" editor and by sender-selected Smart Attachments
                on send. */}
            {Array.isArray(invoice.sections) && invoice.sections
              .filter((s: any) => s && s.isVisible !== false && (
                (s.content && s.content.trim().length > 0) ||
                (Array.isArray(s.images) && s.images.length > 0)
              ))
              .map((section: any) => (
                <div key={section.id} className="mb-3">
                  {section.title && (
                    <h3 className="text-base font-semibold text-gray-900 mb-2">
                      {section.title}
                    </h3>
                  )}
                  {section.content && (
                    <p className="text-sm text-gray-700 whitespace-pre-wrap mb-2">
                      {section.content}
                    </p>
                  )}
                  {Array.isArray(section.images) && section.images.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {section.images.map((url: string, i: number) => (
                        <a
                          key={url + i}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative aspect-square rounded-md overflow-hidden border bg-gray-100 block"
                        >
                          <img
                            src={url}
                            alt=""
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              ))}

            {/* Totals */}
            <div className="flex justify-end mb-3">
              <div className="w-full max-w-sm space-y-1 text-sm">
                <div className="flex justify-between text-gray-700">
                  <span>Subtotal (excl GST):</span>
                  <span>{formatCurrency(subtotal)}</span>
                </div>
                {showInvoiceDiscount && (
                  <>
                    <div className="flex justify-between text-gray-700">
                      <span>{money.discountLabel}:</span>
                      <span>{formatCurrency(-money.discountDollars)}</span>
                    </div>
                    <div className="flex justify-between text-gray-700">
                      <span>Discounted subtotal:</span>
                      <span>{formatCurrency(payable)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-gray-700">
                  <span>GST (15%):</span>
                  <span>{formatCurrency(gstAmount)}</span>
                </div>
                <div className="border-t pt-1">
                  <div className="flex justify-between text-lg font-bold text-gray-900">
                    <span>Total Due:</span>
                    <span>{formatCurrency(totalAmount)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Payment Information — only when the business has set its bank details,
                so a customer is never told to pay into another business's account. */}
            {company.bankAccountNumber ? (
              <div className="border-t pt-3 mb-3">
                <h3 className="text-base font-semibold text-gray-900 mb-2">Payment Information</h3>
                <div className="bg-gray-50 rounded-lg p-2">
                  <div className="text-sm">
                    <p className="font-medium text-gray-900 mb-1">Bank Transfer Details:</p>
                    {company.bankAccountName ? (
                      <p className="text-gray-700">Account Name: {company.bankAccountName}</p>
                    ) : null}
                    <p className="text-gray-700">Account: {company.bankAccountNumber}</p>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Terms */}
            <div className="border-t pt-3">
              <h3 className="text-base font-semibold text-gray-900 mb-2">Terms & Conditions</h3>
              <div className="bg-gray-50 rounded-lg p-2">
                <p className="text-gray-700 text-xs">
                  {invoice.terms || 'Payment due within 7 days of invoice date. Late payments may incur additional charges. GST included where applicable.'}
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="text-center text-xs text-gray-600 mt-3 pt-3 border-t">
              <p>{company.name ? `Thank you for choosing ${company.name}!` : "Thank you!"}</p>
              {company.email || company.phone ? (
                <p className="mt-1">
                  For any questions about this invoice, please contact us at {[company.email, company.phone].filter(Boolean).join(" or ")}.
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}