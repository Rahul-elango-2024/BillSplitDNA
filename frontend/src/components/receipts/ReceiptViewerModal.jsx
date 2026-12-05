import { useEffect, useState } from "react";
import { Download, FileText, Image as ImageIcon, Sparkles, X } from "lucide-react";
import { fetchReceiptBlob, getReceiptDetails } from "../../api/receipts";
import { formatMoney } from "../../utils/currency";
import { extractApiError } from "../../utils/errors";

export default function ReceiptViewerModal({ open, groupId, receiptId, onClose }) {
  const [receipt, setReceipt] = useState(null);
  const [imageUrl, setImageUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const [showRawText, setShowRawText] = useState(false);

  useEffect(() => {
    if (!open || !groupId || !receiptId) return;

    let active = true;
    let createdUrl = "";

    async function load() {
      setLoading(true);
      setError("");
      try {
        const [meta, blob] = await Promise.all([
          getReceiptDetails(groupId, receiptId),
          fetchReceiptBlob(groupId, receiptId, false),
        ]);
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setReceipt(meta);
        setImageUrl(createdUrl);
      } catch (err) {
        if (active) {
          setError(extractApiError(err, "Unable to load receipt."));
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
      setImageUrl("");
    };
  }, [open, groupId, receiptId]);

  if (!open) return null;

  const handleDownload = async () => {
    if (!receipt) return;
    setDownloading(true);
    try {
      const blob = await fetchReceiptBlob(groupId, receiptId, true);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = receipt.original_filename || "receipt.png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractApiError(err, "Unable to download receipt."));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-navy-950/70 p-4 backdrop-blur-sm">
      <div className="my-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-50 px-2.5 py-0.5 text-xs font-semibold text-mint-600">
              <ImageIcon className="h-3.5 w-3.5" /> Authorized Receipt Viewer
            </span>
            <h3 className="mt-2 text-lg font-bold text-slate-900">
              {receipt?.original_filename || "Receipt Attachment"}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {receipt && (
              <button
                type="button"
                onClick={handleDownload}
                disabled={downloading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-mint-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-mint-600 disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5" />
                {downloading ? "Downloading..." : "Download"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close receipt viewer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-6 h-72 animate-pulse rounded-2xl bg-slate-100" />
        ) : (
          receipt && (
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <div className="flex items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 p-3">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt={receipt.original_filename}
                    className="max-h-96 w-auto rounded-lg object-contain"
                  />
                ) : (
                  <p className="text-xs text-slate-500">Preview unavailable</p>
                )}
              </div>

              <div className="space-y-3 text-xs">
                <div className="rounded-xl bg-slate-50 p-3.5">
                  <p className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <Sparkles className="h-3.5 w-3.5 text-mint-500" /> OCR Summary
                  </p>
                  <dl className="mt-2.5 space-y-1.5 text-slate-600">
                    <div className="flex justify-between">
                      <dt>Status</dt>
                      <dd className="font-semibold text-slate-900">{receipt.status}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Confidence</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">
                        {receipt.ocr_confidence !== null ? `${receipt.ocr_confidence}%` : "N/A"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Detected Merchant</dt>
                      <dd className="font-semibold text-slate-900">
                        {receipt.extracted_merchant || "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Detected Date</dt>
                      <dd className="font-semibold text-slate-900">
                        {receipt.extracted_date || "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Detected Total</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">
                        {receipt.extracted_amount
                          ? formatMoney(receipt.extracted_amount, "INR")
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Uploaded By</dt>
                      <dd className="font-medium text-slate-900">{receipt.uploader_name}</dd>
                    </div>
                  </dl>
                </div>

                {receipt.extracted_line_items?.length > 0 && (
                  <div className="rounded-xl border border-slate-200 p-3.5">
                    <p className="font-semibold text-slate-700">Detected Line Items</p>
                    <div className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
                      {receipt.extracted_line_items.map((item, idx) => (
                        <div key={idx} className="flex justify-between text-slate-700">
                          <span className="truncate pr-3">{item.description}</span>
                          <span className="shrink-0 font-semibold tabular-nums">
                            {formatMoney(item.amount, "INR")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {receipt.ocr_raw_text && (
                  <div>
                    <button
                      type="button"
                      onClick={() => setShowRawText((v) => !v)}
                      className="inline-flex items-center gap-1.5 font-semibold text-mint-600 hover:text-mint-500"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {showRawText ? "Hide raw OCR text" : "Show raw OCR text"}
                    </button>
                    {showRawText && (
                      <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-navy-900 p-3 text-[11px] text-slate-200">
                        {receipt.ocr_raw_text}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
