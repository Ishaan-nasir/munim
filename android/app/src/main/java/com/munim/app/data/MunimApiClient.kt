package com.munim.app.data

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import com.munim.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.text.NumberFormat
import java.util.Locale
import java.util.concurrent.TimeUnit

class MunimApiClient(
    private val baseUrl: String = BuildConfig.MUNIM_BASE_URL.trimEnd('/')
) {
    companion object {
        const val DEFAULT_BASE_URL = "https://munim-cwwm3j2fea-el.a.run.app"
        private const val CLIENT_HEADER_NAME = "X-Munim-Client"
        private const val CLIENT_HEADER_VALUE = "web-v1"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }

    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .build()

    suspend fun getHealth(): Result<HealthStatus> = withContext(Dispatchers.IO) {
        runCatching {
            val request = Request.Builder()
                .url("$baseUrl/api/health")
                .get()
                .build()
            val body = executeForJson(request)
            HealthStatus(
                ok = body.optBoolean("ok", body.optString("status").equals("ok", ignoreCase = true) || body.has("service")),
                service = body.optString("service", "munim"),
                version = body.optString("version", ""),
                rawMessage = body.optString("message", body.optString("status", "Healthy"))
            )
        }
    }

    suspend fun getAdvisorSummary(): Result<WorkspaceSummary> = withContext(Dispatchers.IO) {
        runCatching {
            val request = Request.Builder()
                .url("$baseUrl/api/advisor/summary")
                .get()
                .build()
            val root = executeForJson(request)
            val obj = root.optJSONObject("summary") ?: root.optJSONObject("data") ?: root
            parseWorkspaceSummary(obj)
        }
    }

    suspend fun askAdvisor(
        question: String,
        activeInvoiceId: String? = null
    ): Result<AdvisorAnswer> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject().apply {
                put("question", question)
                if (!activeInvoiceId.isNullOrBlank()) {
                    put("activeInvoiceId", activeInvoiceId)
                }
            }
            val request = postJsonRequest("$baseUrl/api/advisor/ask", payload)
            val root = executeForJson(request)
            val obj = root.optJSONObject("data") ?: root
            parseAdvisorAnswer(obj)
        }
    }

    suspend fun getInvoices(limit: Int = 25): Result<List<InvoiceVerdict>> = withContext(Dispatchers.IO) {
        runCatching {
            val request = Request.Builder()
                .url("$baseUrl/api/invoices?limit=$limit")
                .get()
                .build()
            val root = executeForJson(request)
            val arr = root.optJSONArray("invoices")
                ?: root.optJSONArray("items")
                ?: root.optJSONArray("data")
                ?: JSONArray()
            buildList {
                for (i in 0 until arr.length()) {
                    arr.optJSONObject(i)?.let { add(parseInvoice(it)) }
                }
            }
        }
    }

    suspend fun analyzeInvoiceUri(
        context: Context,
        uri: Uri
    ): Result<InvoiceVerdict> = withContext(Dispatchers.IO) {
        runCatching {
            val resolver = context.contentResolver
            val mimeType = resolver.getType(uri) ?: "image/jpeg"
            val fileName = resolveFileName(context, uri, mimeType)
            val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
                ?: throw IOException("Unable to read selected file")

            val fileBody = bytes.toRequestBody(mimeType.toMediaType())
            val multipartBody = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart("file", fileName, fileBody)
                .build()

            val request = Request.Builder()
                .url("$baseUrl/api/invoices/analyze")
                .header(CLIENT_HEADER_NAME, CLIENT_HEADER_VALUE)
                .post(multipartBody)
                .build()

            val root = executeForJson(request)
            val obj = root.optJSONObject("invoice")
                ?: root.optJSONObject("verdict")
                ?: root.optJSONObject("data")
                ?: root
            parseInvoice(obj)
        }
    }

    suspend fun analyzeSample(
        sampleId: String,
        forceReanalyze: Boolean = true
    ): Result<InvoiceVerdict> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject().apply {
                put("sampleId", sampleId)
                put("forceReanalyze", forceReanalyze)
            }
            val request = postJsonRequest("$baseUrl/api/invoices/analyze", payload)
            val root = executeForJson(request)
            val obj = root.optJSONObject("invoice")
                ?: root.optJSONObject("verdict")
                ?: root.optJSONObject("data")
                ?: root
            parseInvoice(obj)
        }
    }

    suspend fun submitDecision(
        invoiceId: String,
        decision: String,
        note: String = "",
        duplicateOverrideReason: String = ""
    ): Result<InvoiceVerdict> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject().apply {
                put("decision", decision)
                if (note.isNotBlank()) put("note", note)
                if (duplicateOverrideReason.isNotBlank()) {
                    put("duplicateOverrideReason", duplicateOverrideReason)
                }
            }
            val request = postJsonRequest("$baseUrl/api/invoices/$invoiceId/decision", payload)
            val root = executeForJson(request)
            val obj = root.optJSONObject("invoice")
                ?: root.optJSONObject("data")
                ?: root
            parseInvoice(obj)
        }
    }

    suspend fun sendVoiceTurn(
        text: String? = null,
        audioBase64: String? = null,
        audioMimeType: String? = null,
        activeInvoiceId: String? = null
    ): Result<VoiceTurnResult> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject().apply {
                if (!text.isNullOrBlank()) put("text", text)
                if (!audioBase64.isNullOrBlank()) put("audioBase64", audioBase64)
                if (!audioMimeType.isNullOrBlank()) put("audioMimeType", audioMimeType)
                if (!activeInvoiceId.isNullOrBlank()) put("activeInvoiceId", activeInvoiceId)
            }
            val request = postJsonRequest("$baseUrl/api/voice/turn", payload)
            val root = executeForJson(request)
            val obj = root.optJSONObject("data") ?: root
            parseVoiceTurn(obj)
        }
    }

    suspend fun seedSamples(reset: Boolean = true): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val payload = JSONObject().apply {
                put("reset", reset)
            }
            val request = postJsonRequest("$baseUrl/api/samples/seed", payload)
            executeForJson(request)
            Unit
        }
    }

    private fun postJsonRequest(url: String, payload: JSONObject): Request {
        val body = payload.toString().toRequestBody(JSON_MEDIA_TYPE)
        return Request.Builder()
            .url(url)
            .header(CLIENT_HEADER_NAME, CLIENT_HEADER_VALUE)
            .post(body)
            .build()
    }

    private fun executeForJson(request: Request): JSONObject {
        client.newCall(request).execute().use { response ->
            val raw = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                val errMsg = runCatching {
                    val errJson = JSONObject(raw)
                    errJson.optString("error").ifBlank {
                        errJson.optString("message").ifBlank { "HTTP ${response.code}" }
                    }
                }.getOrElse {
                    if (raw.isNotBlank()) raw.take(180) else "HTTP ${response.code}"
                }
                throw IOException("API error (${response.code}): $errMsg")
            }
            if (raw.isBlank()) return JSONObject()
            val trimmed = raw.trim()
            return if (trimmed.startsWith("[")) {
                JSONObject().put("items", JSONArray(trimmed))
            } else {
                JSONObject(trimmed)
            }
        }
    }

    private fun resolveFileName(context: Context, uri: Uri, mimeType: String): String {
        context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (nameIdx >= 0 && cursor.moveToFirst()) {
                val name = cursor.getString(nameIdx)
                if (!name.isNullOrBlank()) return name
            }
        }
        val ext = when {
            mimeType.contains("pdf", ignoreCase = true) -> "pdf"
            mimeType.contains("png", ignoreCase = true) -> "png"
            else -> "jpg"
        }
        return "invoice_${System.currentTimeMillis()}.$ext"
    }

    private fun parseWorkspaceSummary(obj: JSONObject): WorkspaceSummary {
        val totals = obj.optJSONObject("totals") ?: obj
        val suppliersArr = obj.optJSONArray("suppliers")
            ?: obj.optJSONArray("vendors")
            ?: JSONArray()
        val suppliers = buildList {
            for (i in 0 until suppliersArr.length()) {
                suppliersArr.optJSONObject(i)?.let { s ->
                    add(
                        SupplierSummary(
                            id = s.optString("id", s.optString("gstin", "sup_$i")),
                            name = s.optString("name", s.optString("supplierName", "Unknown Vendor")),
                            gstin = s.optString("gstin", s.optString("supplierGstin", "")),
                            invoiceCount = s.optInt("invoiceCount", s.optInt("billCount", s.optInt("count", 0))),
                            avgBillFormatted = s.optString("avgBillFormatted").ifBlank {
                                formatRupeesFallback(s.optDouble("avgBill", s.optDouble("avgBillAmount", 0.0)))
                            },
                            totalPaidFormatted = s.optString("totalPaidFormatted").ifBlank {
                                formatRupeesFallback(s.optDouble("totalPaid", s.optDouble("totalAmount", 0.0)))
                            },
                            flagCount = s.optInt("flagCount", s.optInt("flags", 0)),
                            lastVerdict = s.optString("lastVerdict", s.optString("verdict", "SAFE")),
                            notes = s.optString("notes", s.optString("memoryNote", ""))
                        )
                    )
                }
            }
        }

        return WorkspaceSummary(
            savedByMunimFormatted = totals.optString("savedByMunimFormatted").ifBlank {
                totals.optString("protectedAmountFormatted").ifBlank {
                    formatRupeesFallback(totals.optDouble("savedByMunim", 0.0))
                }
            },
            eligibleItcFormatted = totals.optString("eligibleItcFormatted").ifBlank {
                formatRupeesFallback(totals.optDouble("eligibleItc", 0.0))
            },
            blockedItcFormatted = totals.optString("blockedItcFormatted").ifBlank {
                formatRupeesFallback(totals.optDouble("blockedItc", 0.0))
            },
            pendingPayablesFormatted = totals.optString("pendingPayablesFormatted").ifBlank {
                formatRupeesFallback(totals.optDouble("pendingPayables", 0.0))
            },
            totalInvoices = totals.optInt("totalInvoices", totals.optInt("invoiceCount", 0)),
            needsActionCount = totals.optInt("needsActionCount", totals.optInt("pendingCount", 0)),
            approvedCount = totals.optInt("approvedCount", 0),
            rejectedCount = totals.optInt("rejectedCount", 0),
            suppliers = suppliers
        )
    }

    private fun parseInvoice(obj: JSONObject): InvoiceVerdict {
        val amounts = obj.optJSONObject("amounts") ?: obj
        val explanation = obj.optJSONObject("explanation") ?: obj
        val checksArr = obj.optJSONArray("checks")
            ?: obj.optJSONArray("deterministicChecks")
            ?: obj.optJSONArray("auditChecks")
            ?: JSONArray()

        val checks = buildList {
            for (i in 0 until checksArr.length()) {
                checksArr.optJSONObject(i)?.let { c ->
                    add(
                        AuditCheck(
                            id = c.optString("id", "chk_$i"),
                            label = c.optString("label", c.optString("title", c.optString("name", "Check ${i + 1}"))),
                            status = c.optString("status", c.optString("result", "PASS")).uppercase(Locale.US),
                            detail = c.optString("detail", c.optString("message", c.optString("reason", ""))),
                            layer = c.optString("layer", "")
                        )
                    )
                }
            }
        }

        val gstinLayersArr = obj.optJSONArray("gstinLayers")
            ?: obj.optJSONObject("gstinCheck")?.optJSONArray("layers")
            ?: JSONArray()
        val gstinLayers = buildList {
            for (i in 0 until gstinLayersArr.length()) {
                gstinLayersArr.optJSONObject(i)?.let { g ->
                    add(
                        AuditCheck(
                            id = g.optString("id", "gstin_$i"),
                            label = g.optString("label", g.optString("name", "GSTIN Layer ${i + 1}")),
                            status = g.optString("status", "PASS").uppercase(Locale.US),
                            detail = g.optString("detail", g.optString("message", "")),
                            layer = g.optString("layer", "L${i + 1}")
                        )
                    )
                }
            }
        }

        val dupObj = obj.optJSONObject("duplicateProof") ?: obj.optJSONObject("duplicate")
        val duplicateProof = dupObj?.takeIf { it.length() > 0 }?.let { d ->
            val diffArr = d.optJSONArray("diffFields") ?: d.optJSONArray("diffs") ?: JSONArray()
            val diffs = buildList {
                for (i in 0 until diffArr.length()) {
                    diffArr.optJSONObject(i)?.let { df ->
                        add(
                            DiffField(
                                label = df.optString("label", df.optString("field", "")),
                                currentValue = df.optString("currentValue", df.optString("current", "")),
                                previousValue = df.optString("previousValue", df.optString("previous", "")),
                                isSame = df.optBoolean("isSame", df.optBoolean("matched", false))
                            )
                        )
                    }
                }
            }
            DuplicateProof(
                matchedInvoiceId = d.optString("matchedInvoiceId", d.optString("invoiceId", "")),
                matchedInvoiceNumber = d.optString("matchedInvoiceNumber", d.optString("invoiceNumber", "")),
                matchedDate = d.optString("matchedDate", d.optString("invoiceDate", "")),
                matchedSupplier = d.optString("matchedSupplier", d.optString("supplierName", "")),
                matchedAmountFormatted = d.optString("matchedAmountFormatted").ifBlank {
                    formatRupeesFallback(d.optDouble("matchedAmount", 0.0))
                },
                matchReason = d.optString("matchReason", d.optString("reason", "")),
                similarityScore = d.optString("similarityScore", d.optString("confidence", "")),
                diffFields = diffs
            )
        }

        val lineItemsArr = obj.optJSONArray("lineItems") ?: obj.optJSONArray("items") ?: JSONArray()
        val lineItems = buildList {
            for (i in 0 until lineItemsArr.length()) {
                lineItemsArr.optJSONObject(i)?.let { li ->
                    add(
                        LineItem(
                            description = li.optString("description", li.optString("name", "Item ${i + 1}")),
                            hsnSac = li.optString("hsnSac", li.optString("hsn", "")),
                            qty = li.optString("qty", li.optString("quantity", "")),
                            rateFormatted = li.optString("rateFormatted").ifBlank {
                                formatRupeesFallback(li.optDouble("rate", 0.0))
                            },
                            taxRate = li.optString("taxRate", li.optString("gstRate", "")),
                            amountFormatted = li.optString("amountFormatted").ifBlank {
                                formatRupeesFallback(li.optDouble("amount", 0.0))
                            }
                        )
                    )
                }
            }
        }

        val verdictStr = obj.optString("verdict", obj.optString("status", "HOLD")).uppercase(Locale.US)
        return InvoiceVerdict(
            id = obj.optString("id", obj.optString("invoiceId", "")),
            invoiceNumber = obj.optString("invoiceNumber", obj.optString("billNumber", "INV-UNKNOWN")),
            supplierName = obj.optString("supplierName", obj.optString("vendorName", obj.optString("supplier", "Unknown Supplier"))),
            supplierGstin = obj.optString("supplierGstin", obj.optString("gstin", "")),
            invoiceDate = obj.optString("invoiceDate", obj.optString("date", "")),
            totalFormatted = amounts.optString("totalFormatted").ifBlank {
                amounts.optString("totalAmountFormatted").ifBlank {
                    formatRupeesFallback(amounts.optDouble("total", amounts.optDouble("totalAmount", 0.0)))
                }
            },
            subtotalFormatted = amounts.optString("subtotalFormatted").ifBlank {
                formatRupeesFallback(amounts.optDouble("subtotal", 0.0))
            },
            taxFormatted = amounts.optString("taxFormatted").ifBlank {
                amounts.optString("gstFormatted").ifBlank {
                    formatRupeesFallback(amounts.optDouble("tax", amounts.optDouble("gstAmount", 0.0)))
                }
            },
            eligibleItcFormatted = amounts.optString("eligibleItcFormatted").ifBlank {
                formatRupeesFallback(amounts.optDouble("eligibleItc", 0.0))
            },
            blockedItcFormatted = amounts.optString("blockedItcFormatted").ifBlank {
                formatRupeesFallback(amounts.optDouble("blockedItc", 0.0))
            },
            amountAtRiskFormatted = amounts.optString("amountAtRiskFormatted").ifBlank {
                amounts.optString("atRiskFormatted").ifBlank {
                    formatRupeesFallback(amounts.optDouble("amountAtRisk", 0.0))
                }
            },
            verdict = verdictStr,
            riskLevel = obj.optString("riskLevel", if (verdictStr == "SAFE") "LOW" else "HIGH").uppercase(Locale.US),
            summaryEnglish = explanation.optString("summaryEnglish").ifBlank {
                explanation.optString("english", obj.optString("summary", ""))
            },
            summaryHinglish = explanation.optString("summaryHinglish").ifBlank {
                explanation.optString("hinglish", explanation.optString("hindi", ""))
            },
            decision = obj.optString("decision", "PENDING").uppercase(Locale.US),
            decisionNote = obj.optString("decisionNote", ""),
            duplicateOverrideReason = obj.optString("duplicateOverrideReason", ""),
            checks = checks,
            gstinLayers = gstinLayers,
            duplicateProof = duplicateProof,
            lineItems = lineItems,
            sampleId = obj.optString("sampleId", ""),
            createdAt = obj.optString("createdAt", "")
        )
    }

    private fun parseAdvisorAnswer(obj: JSONObject): AdvisorAnswer {
        return AdvisorAnswer(
            answer = obj.optString("answer", obj.optString("reply", obj.optString("text", ""))),
            citations = parseCitations(obj.optJSONArray("citations")),
            figures = parseFigures(obj.optJSONArray("figures")),
            source = obj.optString("source", obj.optString("toolUsed", "advisor"))
        )
    }

    private fun parseVoiceTurn(obj: JSONObject): VoiceTurnResult {
        return VoiceTurnResult(
            transcript = obj.optString("transcript", obj.optString("userTranscript", "")),
            replyText = obj.optString("replyText", obj.optString("reply", obj.optString("answer", ""))),
            replyAudioBase64 = obj.optString("replyAudioBase64").takeIf { it.isNotBlank() && it != "null" },
            replyAudioMimeType = obj.optString("replyAudioMimeType", "audio/wav").takeIf { it.isNotBlank() && it != "null" },
            toolUsed = obj.optString("toolUsed", obj.optString("source", "")),
            activeInvoiceId = obj.optString("activeInvoiceId").takeIf { it.isNotBlank() && it != "null" },
            citations = parseCitations(obj.optJSONArray("citations"))
        )
    }

    private fun parseCitations(arr: JSONArray?): List<AdvisorCitation> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { c ->
                    val id = c.optString("invoiceId", c.optString("id", ""))
                    if (id.isNotBlank()) {
                        add(
                            AdvisorCitation(
                                invoiceId = id,
                                label = c.optString("label", c.optString("invoiceNumber", id)),
                                supplierName = c.optString("supplierName", ""),
                                verdict = c.optString("verdict", "")
                            )
                        )
                    }
                }
            }
        }
    }

    private fun parseFigures(arr: JSONArray?): List<AdvisorFigure> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { f ->
                    add(
                        AdvisorFigure(
                            label = f.optString("label", f.optString("name", "")),
                            value = f.optString("value", f.optString("formatted", ""))
                        )
                    )
                }
            }
        }
    }

    private fun formatRupeesFallback(amount: Double): String {
        if (amount == 0.0) return "₹0"
        val formatter = NumberFormat.getNumberInstance(Locale("en", "IN")).apply {
            maximumFractionDigits = 0
        }
        return "₹${formatter.format(amount)}"
    }
}
