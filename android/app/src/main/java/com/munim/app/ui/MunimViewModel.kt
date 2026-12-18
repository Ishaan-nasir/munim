package com.munim.app.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.munim.app.data.AdvisorChatMessage
import com.munim.app.data.HealthStatus
import com.munim.app.data.InvoiceVerdict
import com.munim.app.data.MunimApiClient
import com.munim.app.data.MunimAudioHelper
import com.munim.app.data.VoiceTurnResult
import com.munim.app.data.WorkspaceSummary
import com.munim.app.ui.components.VoiceOrbState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

enum class MunimTab {
    HOME,
    ADVISOR,
    LEDGER,
    VENDORS
}

data class MunimUiState(
    val currentTab: MunimTab = MunimTab.HOME,
    val health: HealthStatus? = null,
    val summary: WorkspaceSummary = WorkspaceSummary(),
    val invoices: List<InvoiceVerdict> = emptyList(),
    val selectedInvoice: InvoiceVerdict? = null,
    val isLoading: Boolean = false,
    val isAnalyzing: Boolean = false,
    val isSubmittingDecision: Boolean = false,
    val isAdvisorThinking: Boolean = false,
    val bannerMessage: String? = null,
    val errorMessage: String? = null,
    val advisorMessages: List<AdvisorChatMessage> = listOf(
        AdvisorChatMessage(
            id = "welcome",
            isUser = false,
            text = "Namaste! Main aapka Munim hoon. Upload bills or ask anything across your ledger — GSTIN validity, blocked ITC, duplicate traps, or vendor patterns.",
            source = "munim-advisor"
        )
    ),
    val isVoiceSheetOpen: Boolean = false,
    val voiceOrbState: VoiceOrbState = VoiceOrbState.IDLE,
    val lastVoiceTurn: VoiceTurnResult? = null,
    val voiceError: String? = null
)

class MunimViewModel(application: Application) : AndroidViewModel(application) {

    private val api = MunimApiClient()
    private val audioHelper = MunimAudioHelper(application.applicationContext)

    private val _uiState = MutableStateFlow(MunimUiState())
    val uiState: StateFlow<MunimUiState> = _uiState.asStateFlow()

    init {
        refreshAll()
    }

    fun selectTab(tab: MunimTab) {
        _uiState.update { it.copy(currentTab = tab, selectedInvoice = null) }
    }

    fun openInvoice(invoice: InvoiceVerdict) {
        _uiState.update { it.copy(selectedInvoice = invoice) }
    }

    fun openInvoiceById(invoiceId: String) {
        val match = _uiState.value.invoices.firstOrNull {
            it.id == invoiceId || it.invoiceNumber.equals(invoiceId, ignoreCase = true)
        }
        if (match != null) {
            _uiState.update { it.copy(selectedInvoice = match, isVoiceSheetOpen = false) }
        } else {
            viewModelScope.launch {
                val refreshed = api.getInvoices(limit = 25).getOrNull().orEmpty()
                val found = refreshed.firstOrNull {
                    it.id == invoiceId || it.invoiceNumber.equals(invoiceId, ignoreCase = true)
                }
                _uiState.update { state ->
                    state.copy(
                        invoices = if (refreshed.isNotEmpty()) refreshed else state.invoices,
                        selectedInvoice = found,
                        isVoiceSheetOpen = if (found != null) false else state.isVoiceSheetOpen,
                        errorMessage = if (found == null) "Referenced invoice ($invoiceId) not found in recent ledger." else null
                    )
                }
            }
        }
    }

    fun closeVerdict() {
        _uiState.update { it.copy(selectedInvoice = null) }
    }

    fun clearBanner() {
        _uiState.update { it.copy(bannerMessage = null, errorMessage = null) }
    }

    fun refreshAll() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            val healthResult = api.getHealth()
            val summaryResult = api.getAdvisorSummary()
            val invoicesResult = api.getInvoices(limit = 25)

            _uiState.update { state ->
                val firstErr = summaryResult.exceptionOrNull()?.message
                    ?: invoicesResult.exceptionOrNull()?.message
                    ?: healthResult.exceptionOrNull()?.message
                state.copy(
                    isLoading = false,
                    health = healthResult.getOrNull() ?: state.health,
                    summary = summaryResult.getOrNull() ?: state.summary,
                    invoices = invoicesResult.getOrNull() ?: state.invoices,
                    errorMessage = firstErr
                )
            }
        }
    }

    fun analyzeFileUri(uri: Uri) {
        viewModelScope.launch {
            _uiState.update { it.copy(isAnalyzing = true, errorMessage = null, bannerMessage = "Auditing bill with deterministic + AI checks...") }
            val result = api.analyzeInvoiceUri(getApplication(), uri)
            result.onSuccess { verdict ->
                upsertInvoiceAndRefresh(verdict)
                _uiState.update {
                    it.copy(
                        isAnalyzing = false,
                        selectedInvoice = verdict,
                        bannerMessage = null
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isAnalyzing = false,
                        bannerMessage = null,
                        errorMessage = err.message ?: "Failed to analyze uploaded bill"
                    )
                }
            }
        }
    }

    fun runDemoSample(sampleId: String, label: String) {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isAnalyzing = true,
                    errorMessage = null,
                    bannerMessage = "Running $label audit..."
                )
            }
            val result = api.analyzeSample(sampleId = sampleId, forceReanalyze = true)
            result.onSuccess { verdict ->
                upsertInvoiceAndRefresh(verdict)
                _uiState.update {
                    it.copy(
                        isAnalyzing = false,
                        selectedInvoice = verdict,
                        bannerMessage = null
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isAnalyzing = false,
                        bannerMessage = null,
                        errorMessage = err.message ?: "Failed to analyze demo sample"
                    )
                }
            }
        }
    }

    fun seedDemoSamples() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null, bannerMessage = "Resetting demo ledger...") }
            api.seedSamples(reset = true)
                .onSuccess {
                    refreshAll()
                    _uiState.update { it.copy(bannerMessage = "Demo samples re-seeded.") }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            bannerMessage = null,
                            errorMessage = err.message ?: "Failed to seed samples"
                        )
                    }
                }
        }
    }

    fun submitDecision(
        invoiceId: String,
        decision: String,
        note: String = "",
        duplicateOverrideReason: String = ""
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingDecision = true, errorMessage = null) }
            api.submitDecision(
                invoiceId = invoiceId,
                decision = decision,
                note = note,
                duplicateOverrideReason = duplicateOverrideReason
            ).onSuccess { updated ->
                upsertInvoiceAndRefresh(updated)
                _uiState.update {
                    it.copy(
                        isSubmittingDecision = false,
                        selectedInvoice = updated,
                        bannerMessage = "Marked ${updated.invoiceNumber} as ${updated.decision}"
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isSubmittingDecision = false,
                        errorMessage = err.message ?: "Failed to save decision"
                    )
                }
            }
        }
    }

    fun askAdvisor(question: String) {
        val trimmed = question.trim()
        if (trimmed.isBlank()) return

        val userMsg = AdvisorChatMessage(
            id = UUID.randomUUID().toString(),
            isUser = true,
            text = trimmed
        )

        _uiState.update {
            it.copy(
                isAdvisorThinking = true,
                errorMessage = null,
                advisorMessages = it.advisorMessages + userMsg
            )
        }

        viewModelScope.launch {
            val activeId = _uiState.value.selectedInvoice?.id
            api.askAdvisor(question = trimmed, activeInvoiceId = activeId)
                .onSuccess { answer ->
                    val replyMsg = AdvisorChatMessage(
                        id = UUID.randomUUID().toString(),
                        isUser = false,
                        text = answer.answer.ifBlank { "No answer returned." },
                        citations = answer.citations,
                        figures = answer.figures,
                        source = answer.source
                    )
                    _uiState.update {
                        it.copy(
                            isAdvisorThinking = false,
                            advisorMessages = it.advisorMessages + replyMsg
                        )
                    }
                }
                .onFailure { err ->
                    val errReply = AdvisorChatMessage(
                        id = UUID.randomUUID().toString(),
                        isUser = false,
                        text = "Unable to reach Advisor: ${err.message ?: "Unknown error"}"
                    )
                    _uiState.update {
                        it.copy(
                            isAdvisorThinking = false,
                            advisorMessages = it.advisorMessages + errReply
                        )
                    }
                }
        }
    }

    fun openVoiceSheet() {
        _uiState.update { it.copy(isVoiceSheetOpen = true, voiceError = null) }
    }

    fun closeVoiceSheet() {
        if (_uiState.value.voiceOrbState == VoiceOrbState.LISTENING) {
            audioHelper.stopRecording()
        }
        audioHelper.stopPlayback()
        _uiState.update {
            it.copy(
                isVoiceSheetOpen = false,
                voiceOrbState = VoiceOrbState.IDLE,
                voiceError = null
            )
        }
    }

    fun togglePushToTalk() {
        when (_uiState.value.voiceOrbState) {
            VoiceOrbState.IDLE -> startVoiceRecording()
            VoiceOrbState.LISTENING -> stopVoiceRecordingAndSend()
            VoiceOrbState.SPEAKING -> {
                audioHelper.stopPlayback()
                _uiState.update { it.copy(voiceOrbState = VoiceOrbState.IDLE) }
            }
            VoiceOrbState.THINKING -> Unit
        }
    }

    private fun startVoiceRecording() {
        audioHelper.stopPlayback()
        val started = audioHelper.startRecording()
        if (started) {
            _uiState.update { it.copy(voiceOrbState = VoiceOrbState.LISTENING, voiceError = null) }
        } else {
            _uiState.update {
                it.copy(
                    voiceOrbState = VoiceOrbState.IDLE,
                    voiceError = "Microphone could not start. Check audio permissions or use quick chips below."
                )
            }
        }
    }

    private fun stopVoiceRecordingAndSend() {
        val recorded = audioHelper.stopRecording()
        if (recorded == null) {
            _uiState.update {
                it.copy(
                    voiceOrbState = VoiceOrbState.IDLE,
                    voiceError = "No audio captured. Hold or tap again to speak clearly."
                )
            }
            return
        }
        sendVoiceRequest(
            text = null,
            audioBase64 = recorded.base64,
            audioMimeType = recorded.mimeType
        )
    }

    fun sendVoiceTextQuery(text: String) {
        if (text.isBlank()) return
        audioHelper.stopPlayback()
        sendVoiceRequest(text = text.trim(), audioBase64 = null, audioMimeType = null)
    }

    private fun sendVoiceRequest(
        text: String?,
        audioBase64: String?,
        audioMimeType: String?
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(voiceOrbState = VoiceOrbState.THINKING, voiceError = null) }
            val activeId = _uiState.value.selectedInvoice?.id
            api.sendVoiceTurn(
                text = text,
                audioBase64 = audioBase64,
                audioMimeType = audioMimeType,
                activeInvoiceId = activeId
            ).onSuccess { turn ->
                _uiState.update { it.copy(lastVoiceTurn = turn) }
                val audioB64 = turn.replyAudioBase64
                if (!audioB64.isNullOrBlank()) {
                    _uiState.update { it.copy(voiceOrbState = VoiceOrbState.SPEAKING) }
                    audioHelper.playBase64Audio(
                        base64Audio = audioB64,
                        mimeType = turn.replyAudioMimeType,
                        onComplete = {
                            _uiState.update { it.copy(voiceOrbState = VoiceOrbState.IDLE) }
                        },
                        onError = { errMsg ->
                            _uiState.update {
                                it.copy(
                                    voiceOrbState = VoiceOrbState.IDLE,
                                    voiceError = errMsg
                                )
                            }
                        }
                    )
                } else {
                    _uiState.update { it.copy(voiceOrbState = VoiceOrbState.IDLE) }
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        voiceOrbState = VoiceOrbState.IDLE,
                        voiceError = err.message ?: "Voice turn failed"
                    )
                }
            }
        }
    }

    private fun upsertInvoiceAndRefresh(verdict: InvoiceVerdict) {
        _uiState.update { state ->
            val existingIdx = state.invoices.indexOfFirst { it.id == verdict.id && verdict.id.isNotBlank() }
            val updatedList = if (existingIdx >= 0) {
                state.invoices.toMutableList().apply { set(existingIdx, verdict) }
            } else {
                listOf(verdict) + state.invoices
            }
            state.copy(invoices = updatedList)
        }
        viewModelScope.launch {
            api.getAdvisorSummary().onSuccess { summary ->
                _uiState.update { it.copy(summary = summary) }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        audioHelper.release()
    }
}
