package com.munim.app.data

data class HealthStatus(
    val ok: Boolean,
    val service: String = "munim",
    val version: String = "",
    val rawMessage: String = ""
)

data class SupplierSummary(
    val id: String,
    val name: String,
    val gstin: String = "",
    val invoiceCount: Int = 0,
    val avgBillFormatted: String = "₹0",
    val totalPaidFormatted: String = "₹0",
    val flagCount: Int = 0,
    val lastVerdict: String = "SAFE",
    val notes: String = ""
)

data class WorkspaceSummary(
    val savedByMunimFormatted: String = "₹0",
    val eligibleItcFormatted: String = "₹0",
    val blockedItcFormatted: String = "₹0",
    val pendingPayablesFormatted: String = "₹0",
    val totalInvoices: Int = 0,
    val needsActionCount: Int = 0,
    val approvedCount: Int = 0,
    val rejectedCount: Int = 0,
    val suppliers: List<SupplierSummary> = emptyList()
)

data class AuditCheck(
    val id: String,
    val label: String,
    val status: String, // "PASS", "WARN", "FAIL"
    val detail: String,
    val layer: String = ""
)

data class DiffField(
    val label: String,
    val currentValue: String,
    val previousValue: String,
    val isSame: Boolean
)

data class DuplicateProof(
    val matchedInvoiceId: String = "",
    val matchedInvoiceNumber: String = "",
    val matchedDate: String = "",
    val matchedSupplier: String = "",
    val matchedAmountFormatted: String = "",
    val matchReason: String = "",
    val similarityScore: String = "",
    val diffFields: List<DiffField> = emptyList()
)

data class LineItem(
    val description: String,
    val hsnSac: String = "",
    val qty: String = "",
    val rateFormatted: String = "",
    val taxRate: String = "",
    val amountFormatted: String = ""
)

data class InvoiceVerdict(
    val id: String,
    val invoiceNumber: String,
    val supplierName: String,
    val supplierGstin: String = "",
    val invoiceDate: String = "",
    val totalFormatted: String = "₹0",
    val subtotalFormatted: String = "₹0",
    val taxFormatted: String = "₹0",
    val eligibleItcFormatted: String = "₹0",
    val blockedItcFormatted: String = "₹0",
    val amountAtRiskFormatted: String = "₹0",
    val verdict: String = "HOLD", // "HOLD", "SAFE", "WARN"
    val riskLevel: String = "HIGH", // "HIGH", "MEDIUM", "LOW"
    val summaryEnglish: String = "",
    val summaryHinglish: String = "",
    val decision: String = "PENDING", // "PENDING", "APPROVED", "REJECTED", "HOLD"
    val decisionNote: String = "",
    val duplicateOverrideReason: String = "",
    val checks: List<AuditCheck> = emptyList(),
    val gstinLayers: List<AuditCheck> = emptyList(),
    val duplicateProof: DuplicateProof? = null,
    val lineItems: List<LineItem> = emptyList(),
    val sampleId: String = "",
    val createdAt: String = ""
) {
    val isHold: Boolean
        get() = verdict.equals("HOLD", ignoreCase = true) ||
            verdict.equals("REJECT", ignoreCase = true) ||
            riskLevel.equals("HIGH", ignoreCase = true)

    val isSafe: Boolean
        get() = verdict.equals("SAFE", ignoreCase = true) ||
            verdict.equals("PASS", ignoreCase = true) ||
            verdict.equals("CLEAN", ignoreCase = true)

    val needsAction: Boolean
        get() = decision.equals("PENDING", ignoreCase = true) ||
            decision.equals("NEEDS_ACTION", ignoreCase = true) ||
            decision.isBlank()
}

data class AdvisorCitation(
    val invoiceId: String,
    val label: String,
    val supplierName: String = "",
    val verdict: String = ""
)

data class AdvisorFigure(
    val label: String,
    val value: String
)

data class AdvisorAnswer(
    val answer: String,
    val citations: List<AdvisorCitation> = emptyList(),
    val figures: List<AdvisorFigure> = emptyList(),
    val source: String = ""
)

data class AdvisorChatMessage(
    val id: String,
    val isUser: Boolean,
    val text: String,
    val citations: List<AdvisorCitation> = emptyList(),
    val figures: List<AdvisorFigure> = emptyList(),
    val source: String = ""
)

data class VoiceTurnResult(
    val transcript: String = "",
    val replyText: String = "",
    val replyAudioBase64: String? = null,
    val replyAudioMimeType: String? = null,
    val toolUsed: String = "",
    val activeInvoiceId: String? = null,
    val citations: List<AdvisorCitation> = emptyList()
)
