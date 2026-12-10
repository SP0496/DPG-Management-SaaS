package com.pgmanagement.saas.modules.payment.service;

import com.pgmanagement.saas.modules.invoice.dto.response.InvoiceItemResponse;
import com.pgmanagement.saas.modules.invoice.entity.RentInvoice;
import com.pgmanagement.saas.modules.payment.dto.response.PaymentReceiptResponse;
import com.pgmanagement.saas.shared.util.MoneyUtils;
import org.springframework.stereotype.Service;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/**
 * Generates multi-page standard PDF 1.4 documents for StayLedger verified paid rent invoices
 * and official payment receipts using authoritative database records without external binaries.
 */
@Service
public class PdfDocumentService {

    private static final DateTimeFormatter DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");
    private static final DateTimeFormatter MONTH_FMT = DateTimeFormatter.ofPattern("MMM yyyy");
    private static final DateTimeFormatter INSTANT_FMT =
            DateTimeFormatter.ofPattern("dd MMM yyyy, hh:mm a 'IST'").withZone(ZoneId.of("Asia/Kolkata"));

    public byte[] generatePaidInvoicePdf(PaidInvoicePdfModel model) {
        RentInvoice invoice = model.invoice();
        List<PdfLine> lines = new ArrayList<>();
        lines.add(PdfLine.heading("STAYLEDGER - VERIFIED RENT INVOICE", "STATUS: PAID"));
        lines.add(PdfLine.sub("Invoice Number: " + invoice.getInvoiceNumber()
                + "   |   Invoice Date: " + (model.invoiceIssuedAt() != null
                        ? INSTANT_FMT.format(model.invoiceIssuedAt())
                        : (invoice.getPaidAt() != null ? INSTANT_FMT.format(invoice.getPaidAt()) : "-"))
                + "   |   Payment Status: PAID"));
        lines.add(PdfLine.blank());

        lines.add(PdfLine.section("OWNER & PROPERTY DETAILS"));
        lines.add(PdfLine.text("Business / Owner: " + safe(model.ownerBusinessName(), "PG Management")));
        if (hasText(model.ownerAddress())) {
            lines.add(PdfLine.text("Owner Address: " + model.ownerAddress().trim()));
        }
        if (hasText(model.ownerContact())) {
            lines.add(PdfLine.text("Owner Contact: " + model.ownerContact().trim()));
        }
        if (hasText(model.ownerGstin())) {
            lines.add(PdfLine.text("GSTIN: " + model.ownerGstin().trim()));
        }
        lines.add(PdfLine.text("PG Property: " + safe(model.propertyName(), "-")));
        if (hasText(model.propertyAddress())) {
            lines.add(PdfLine.text("Property Address: " + model.propertyAddress().trim()));
        }
        lines.add(PdfLine.blank());

        lines.add(PdfLine.section("RESIDENT & ACCOMMODATION"));
        lines.add(PdfLine.text("Resident: " + safe(model.residentName(), "-")
                + " (" + safe(model.residentPhone(), "-") + ")"));
        lines.add(PdfLine.text("Floor: " + model.floorNumber()
                + "   |   Room: " + safe(model.roomNumber(), "-")
                + "   |   Bed: " + safe(model.bedCode(), "-")));
        String periodStart = invoice.getBillingPeriodStart() != null
                ? invoice.getBillingPeriodStart().format(DATE_FMT)
                : invoice.getBillingMonth().format(DATE_FMT);
        String periodEnd = invoice.getBillingPeriodEnd() != null
                ? invoice.getBillingPeriodEnd().format(DATE_FMT)
                : invoice.getBillingMonth().withDayOfMonth(invoice.getBillingMonth().lengthOfMonth()).format(DATE_FMT);
        String periodText = "Billing Period: " + periodStart + " to " + periodEnd
                + " (" + invoice.getBillingMonth().format(MONTH_FMT) + ")";
        if (invoice.isProrated() && invoice.getOccupiedDays() != null && invoice.getTotalMonthDays() != null) {
            periodText += " [Prorated " + invoice.getOccupiedDays() + "/" + invoice.getTotalMonthDays() + " days]";
        }
        lines.add(PdfLine.text(periodText));
        lines.add(PdfLine.text("Original Due Date: " + invoice.getDueDate().format(DATE_FMT)));
        lines.add(PdfLine.blank());

        lines.add(PdfLine.section("RENT & CHARGES BREAKDOWN"));
        if (model.items() != null && !model.items().isEmpty()) {
            for (InvoiceItemResponse item : model.items()) {
                lines.add(PdfLine.pair("[" + item.getItemType().name() + "] " + item.getDescription(),
                        MoneyUtils.formatInrFromPaise(item.getAmountPaise())));
            }
        } else {
            long basePaise = resolveBasePaise(invoice);
            lines.add(PdfLine.pair("[BASE_RENT] Monthly Rent", MoneyUtils.formatInrFromPaise(basePaise)));
            if (invoice.getAdditionalChargesPaise() > 0) {
                lines.add(PdfLine.pair("[ADDITIONAL_CHARGE] Utility / Additional Charges",
                        MoneyUtils.formatInrFromPaise(invoice.getAdditionalChargesPaise())));
            }
            if (invoice.getPenaltyFeePaise() > 0) {
                lines.add(PdfLine.pair("[PENALTY] Late Fee",
                        MoneyUtils.formatInrFromPaise(invoice.getPenaltyFeePaise())));
            }
            if (invoice.getDiscountAmountPaise() > 0) {
                lines.add(PdfLine.pair("[DISCOUNT] Applied Discount",
                        "-" + MoneyUtils.formatInrFromPaise(invoice.getDiscountAmountPaise())));
            }
            if (invoice.getTaxAmountPaise() > 0) {
                lines.add(PdfLine.pair("[TAX] Applicable GST",
                        MoneyUtils.formatInrFromPaise(invoice.getTaxAmountPaise())));
            }
        }
        if (invoice.getTaxAmountPaise() > 0 && hasText(model.ownerGstin())) {
            long halfTax = invoice.getTaxAmountPaise() / 2;
            long remTax = invoice.getTaxAmountPaise() - halfTax;
            lines.add(PdfLine.text("Tax Split (GSTIN " + model.ownerGstin().trim() + "): CGST "
                    + MoneyUtils.formatInrFromPaise(halfTax) + " + SGST " + MoneyUtils.formatInrFromPaise(remTax)));
        }
        lines.add(PdfLine.blank());

        long totalPaise = resolveTotalPaise(invoice);
        long paidPaise = resolvePaidPaise(invoice);
        lines.add(PdfLine.section("VERIFIED PAYMENT CONFIRMATION"));
        lines.add(PdfLine.pair("Total Invoice Amount", MoneyUtils.formatInrFromPaise(totalPaise)));
        lines.add(PdfLine.pair("Total Amount Paid", MoneyUtils.formatInrFromPaise(paidPaise)));
        lines.add(PdfLine.pair("Payment Status", "PAID"));
        lines.add(PdfLine.pair("Payment Date & Time",
                model.paymentPaidAt() != null ? INSTANT_FMT.format(model.paymentPaidAt()) : "-"));
        lines.add(PdfLine.pair("Payment Method", safe(model.paymentMethodLabel(), "-")));
        lines.add(PdfLine.pair("Transaction / Reference ID", safe(model.transactionReference(), "-")));
        lines.add(PdfLine.pair("Linked Receipt Number", safe(model.receiptNumber(), "-")));
        lines.add(PdfLine.blank());
        lines.add(PdfLine.text("Generated automatically by StayLedger after verified backend payment confirmation."));

        return renderMultiPagePdf(lines);
    }

    public byte[] generateReceiptPdf(
            PaymentReceiptResponse receipt,
            int floorNumber,
            String billingMonthLabel,
            String billingPeriodLabel,
            String remainingBalanceInr,
            String verificationSource,
            String ownerGstin) {

        List<PdfLine> lines = new ArrayList<>();
        lines.add(PdfLine.heading("STAYLEDGER - OFFICIAL PAYMENT RECEIPT", "STATUS: SUCCESSFUL"));
        lines.add(PdfLine.sub("Receipt Number: " + safe(receipt.getReceiptNumber(), "-")
                + "   |   Payment Status: SUCCESSFUL"
                + "   |   Verified By: " + safe(verificationSource, "BACKEND_VERIFIED")));
        lines.add(PdfLine.blank());

        lines.add(PdfLine.section("PAYMENT DETAILS"));
        lines.add(PdfLine.pair("Amount Received", safe(receipt.getCurrency(), "INR") + " "
                + (receipt.getAmount() != null ? receipt.getAmount().toPlainString() : "0.00")));
        lines.add(PdfLine.pair("Payment Status", "SUCCESSFUL"));
        lines.add(PdfLine.pair("Payment Date & Time",
                receipt.getPaidAt() != null ? INSTANT_FMT.format(receipt.getPaidAt()) : "-"));
        lines.add(PdfLine.pair("Payment Method", receipt.getPaymentMethod() != null ? receipt.getPaymentMethod().name() : "-"));
        lines.add(PdfLine.pair("Transaction / Reference ID", safe(receipt.getReferenceNumber(), "-")));
        lines.add(PdfLine.pair("Remaining Invoice Balance", "INR " + safe(remainingBalanceInr, "0.00")));
        lines.add(PdfLine.blank());

        lines.add(PdfLine.section("RESIDENT, OWNER & ACCOMMODATION"));
        lines.add(PdfLine.text("Resident: " + safe(receipt.getResidentName(), "-")
                + " (" + safe(receipt.getResidentPhone(), "-") + ")"));
        lines.add(PdfLine.text("PG Business / Owner: " + safe(receipt.getOwnerBusinessName(), "PG Management")
                + (hasText(ownerGstin) ? "   |   GSTIN: " + ownerGstin.trim() : "")));
        lines.add(PdfLine.text("Property: " + safe(receipt.getPropertyName(), "-")));
        if (hasText(receipt.getPropertyAddress())) {
            lines.add(PdfLine.text("Address: " + receipt.getPropertyAddress()));
        }
        lines.add(PdfLine.text("Floor: " + floorNumber
                + "   |   Room: " + safe(receipt.getRoomNumber(), "-")
                + "   |   Bed: " + safe(receipt.getBedNumber(), "-")));
        lines.add(PdfLine.text("Invoice Reference: " + safe(receipt.getInvoiceNumber(), "-")
                + "   |   Billing Period: " + safe(billingPeriodLabel, safe(billingMonthLabel, "-"))));
        if (hasText(receipt.getNotes())) {
            lines.add(PdfLine.text("Remarks: " + receipt.getNotes()));
        }
        lines.add(PdfLine.blank());
        lines.add(PdfLine.text("Official StayLedger payment receipt issued strictly after backend payment verification."));

        return renderMultiPagePdf(lines);
    }

    private byte[] renderMultiPagePdf(List<PdfLine> rawLines) {
        List<PdfLine> wrapped = new ArrayList<>();
        for (PdfLine line : rawLines) {
            if (line.isHeading || line.isSection || line.isPair || line.text.isEmpty()) {
                wrapped.add(line);
                continue;
            }
            for (String chunk : wrapText(line.text, 88)) {
                wrapped.add(new PdfLine(chunk, false, false, line.isSub, false, null, null));
            }
        }

        List<String> pageStreams = new ArrayList<>();
        StringBuilder currentStream = new StringBuilder();
        int y = startFirstPageHeader(currentStream, wrapped);
        int idx = (!wrapped.isEmpty() && wrapped.get(0).isHeading) ? 1 : 0;

        while (idx < wrapped.size()) {
            PdfLine line = wrapped.get(idx);
            int neededHeight = line.text.isEmpty() ? 10 : (line.isSection ? 22 : (line.isSub ? 18 : 15));
            if (y - neededHeight < 52) {
                pageStreams.add(currentStream.toString());
                currentStream = new StringBuilder();
                y = startContinuationPageHeader(currentStream);
            }

            if (line.text.isEmpty()) {
                y -= 10;
            } else if (line.isSection) {
                currentStream.append("0.918 0.965 1.000 rg 36 ").append(y - 4).append(" 523 18 re f\n");
                currentStream.append("BT /F2 10 Tf 0.078 0.169 0.290 rg 42 ").append(y).append(" Td (")
                        .append(pdfStr(line.text)).append(") Tj ET\n");
                y -= 22;
            } else if (line.isSub) {
                currentStream.append("BT /F2 9.5 Tf 0.078 0.169 0.290 rg 42 ").append(y).append(" Td (")
                        .append(pdfStr(line.text)).append(") Tj ET\n");
                y -= 17;
            } else if (line.isPair) {
                String left = truncate(line.text, 62);
                String right = safe(line.rightText, "");
                currentStream.append("BT /F1 10 Tf 0.120 0.160 0.220 rg 42 ").append(y).append(" Td (")
                        .append(pdfStr(left)).append(") Tj ET\n");
                currentStream.append("BT /F2 10 Tf 0.078 0.169 0.290 rg 430 ").append(y).append(" Td (")
                        .append(pdfStr(right)).append(") Tj ET\n");
                y -= 15;
            } else {
                currentStream.append("BT /F1 10 Tf 0.120 0.160 0.220 rg 42 ").append(y).append(" Td (")
                        .append(pdfStr(line.text)).append(") Tj ET\n");
                y -= 15;
            }
            idx++;
        }
        pageStreams.add(currentStream.toString());

        return assemblePdfDocument(pageStreams);
    }

    private int startFirstPageHeader(StringBuilder stream, List<PdfLine> lines) {
        stream.append("0.078 0.169 0.290 rg 36 756 523 50 re f\n");
        stream.append("1.000 0.549 0.259 rg 36 752 523 4 re f\n");
        if (!lines.isEmpty() && lines.get(0).isHeading) {
            PdfLine head = lines.get(0);
            stream.append("BT /F2 13 Tf 1.000 1.000 1.000 rg 46 778 Td (")
                    .append(pdfStr(head.text)).append(") Tj ET\n");
            if (hasText(head.badgeText)) {
                stream.append("BT /F2 10 Tf 1.000 0.549 0.259 rg 442 778 Td (")
                        .append(pdfStr(head.badgeText)).append(") Tj ET\n");
            }
        }
        return 730;
    }

    private int startContinuationPageHeader(StringBuilder stream) {
        stream.append("0.078 0.169 0.290 rg 36 792 523 22 re f\n");
        stream.append("BT /F2 9 Tf 1.000 1.000 1.000 rg 44 799 Td (STAYLEDGER - CONTINUED) Tj ET\n");
        return 770;
    }

    private byte[] assemblePdfDocument(List<String> pageStreams) {
        List<Integer> offsets = new ArrayList<>();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        writeAscii(out, "%PDF-1.4\n");

        // Obj 1: Catalog, Obj 2: Pages, Obj 3: Helvetica, Obj 4: Helvetica-Bold
        int pageCount = pageStreams.size();
        StringBuilder kids = new StringBuilder();
        for (int p = 0; p < pageCount; p++) {
            int pageObjNum = 5 + (p * 2);
            if (p > 0) kids.append(' ');
            kids.append(pageObjNum).append(" 0 R");
        }

        offsets.add(out.size());
        writeAscii(out, "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

        offsets.add(out.size());
        writeAscii(out, "2 0 obj\n<< /Type /Pages /Kids [" + kids + "] /Count " + pageCount + " >>\nendobj\n");

        offsets.add(out.size());
        writeAscii(out, "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");

        offsets.add(out.size());
        writeAscii(out, "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n");

        for (int p = 0; p < pageCount; p++) {
            int pageObjNum = 5 + (p * 2);
            int streamObjNum = pageObjNum + 1;
            byte[] contentBytes = pageStreams.get(p).getBytes(StandardCharsets.US_ASCII);

            offsets.add(out.size());
            writeAscii(out, pageObjNum + " 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
                    + "/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + streamObjNum + " 0 R >>\nendobj\n");

            offsets.add(out.size());
            writeAscii(out, streamObjNum + " 0 obj\n<< /Length " + contentBytes.length + " >>\nstream\n");
            out.write(contentBytes, 0, contentBytes.length);
            writeAscii(out, "\nendstream\nendobj\n");
        }

        int xrefStart = out.size();
        writeAscii(out, "xref\n0 " + (offsets.size() + 1) + "\n");
        writeAscii(out, "0000000000 65535 f \n");
        for (int off : offsets) {
            writeAscii(out, String.format("%010d 00000 n \n", off));
        }
        writeAscii(out, "trailer\n<< /Size " + (offsets.size() + 1) + " /Root 1 0 R >>\n");
        writeAscii(out, "startxref\n" + xrefStart + "\n%%EOF\n");
        return out.toByteArray();
    }

    private List<String> wrapText(String text, int maxLen) {
        List<String> lines = new ArrayList<>();
        String remaining = sanitizeAscii(text).trim();
        while (remaining.length() > maxLen) {
            int cut = remaining.lastIndexOf(' ', maxLen);
            if (cut <= 20) {
                cut = maxLen;
            }
            lines.add(remaining.substring(0, cut).trim());
            remaining = remaining.substring(cut).trim();
        }
        if (!remaining.isEmpty()) {
            lines.add(remaining);
        }
        return lines;
    }

    private long resolveBasePaise(RentInvoice inv) {
        return inv.getBaseRentPaise() > 0 || inv.getBaseRent() == null
                ? inv.getBaseRentPaise() : MoneyUtils.toPaise(inv.getBaseRent());
    }

    private long resolveTotalPaise(RentInvoice inv) {
        return inv.getTotalAmountPaise() > 0 || inv.getTotalAmount() == null
                ? inv.getTotalAmountPaise() : MoneyUtils.toPaise(inv.getTotalAmount());
    }

    private long resolvePaidPaise(RentInvoice inv) {
        return inv.getPaidAmountPaise() > 0 || inv.getPaidAmount() == null
                ? inv.getPaidAmountPaise() : MoneyUtils.toPaise(inv.getPaidAmount());
    }

    private void writeAscii(ByteArrayOutputStream out, String text) {
        byte[] bytes = text.getBytes(StandardCharsets.US_ASCII);
        out.write(bytes, 0, bytes.length);
    }

    private String pdfStr(String s) {
        return sanitizeAscii(s).replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)");
    }

    private String sanitizeAscii(String input) {
        if (input == null) return "";
        StringBuilder sb = new StringBuilder(input.length());
        for (int i = 0; i < input.length(); i++) {
            char c = input.charAt(i);
            sb.append(c >= 32 && c <= 126 ? c : ' ');
        }
        return sb.toString();
    }

    private String truncate(String val, int max) {
        if (val == null || val.length() <= max) return val;
        return val.substring(0, max - 3) + "...";
    }

    private String safe(String val, String fallback) {
        return (val == null || val.isBlank()) ? fallback : val.trim();
    }

    private boolean hasText(String val) {
        return val != null && !val.isBlank();
    }

    public record PaidInvoicePdfModel(
            RentInvoice invoice,
            List<InvoiceItemResponse> items,
            String ownerBusinessName,
            String ownerAddress,
            String ownerContact,
            String ownerGstin,
            String propertyName,
            String propertyAddress,
            int floorNumber,
            String roomNumber,
            String bedCode,
            String residentName,
            String residentPhone,
            Instant invoiceIssuedAt,
            Instant paymentPaidAt,
            String paymentMethodLabel,
            String transactionReference,
            String receiptNumber) {
    }

    private static class PdfLine {
        final String text;
        final boolean isHeading;
        final boolean isSection;
        final boolean isSub;
        final boolean isPair;
        final String rightText;
        final String badgeText;

        private PdfLine(String text, boolean isHeading, boolean isSection, boolean isSub,
                        boolean isPair, String rightText, String badgeText) {
            this.text = text;
            this.isHeading = isHeading;
            this.isSection = isSection;
            this.isSub = isSub;
            this.isPair = isPair;
            this.rightText = rightText;
            this.badgeText = badgeText;
        }

        static PdfLine heading(String text, String badge) {
            return new PdfLine(text, true, false, false, false, null, badge);
        }

        static PdfLine section(String text) {
            return new PdfLine(text, false, true, false, false, null, null);
        }

        static PdfLine sub(String text) {
            return new PdfLine(text, false, false, true, false, null, null);
        }

        static PdfLine text(String text) {
            return new PdfLine(text, false, false, false, false, null, null);
        }

        static PdfLine pair(String left, String right) {
            return new PdfLine(left, false, false, false, true, right, null);
        }

        static PdfLine blank() {
            return new PdfLine("", false, false, false, false, null, null);
        }
    }
}
