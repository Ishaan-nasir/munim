package com.munim.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.munim.app.ui.MunimUiState
import com.munim.app.ui.components.ArchivalCard
import com.munim.app.ui.components.PulsatingVoiceOrb
import com.munim.app.ui.components.VoiceOrbState
import com.munim.app.ui.theme.MunimPalette

private val hinglishQuickVoiceChips = listOf(
    "Is bill mein kya risk hai?",
    "Mera total blocked ITC kitna hai?",
    "Kaunsa supplier duplicate bill bhej raha hai?",
    "Approve karne se pehle check batao"
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun VoiceSheet(
    state: MunimUiState,
    onOrbTap: () -> Unit,
    onQuickAsk: (String) -> Unit,
    onOpenCitation: (String) -> Unit,
    onDismiss: () -> Unit
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = MunimPalette.CardSurface,
        contentColor = MunimPalette.InkPrimary
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = "MUNIM VOICE",
                        style = MaterialTheme.typography.labelMedium,
                        color = MunimPalette.ForestGreen
                    )
                    Text(
                        text = state.selectedInvoice?.let { "Context: ${it.invoiceNumber}" }
                            ?: "Full Ledger Voice Assistant",
                        style = MaterialTheme.typography.titleMedium,
                        color = MunimPalette.InkPrimary
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(Icons.Rounded.Close, contentDescription = "Close voice sheet")
                }
            }

            PulsatingVoiceOrb(
                state = state.voiceOrbState,
                onClick = onOrbTap,
                orbSize = 156.dp
            )

            Text(
                text = when (state.voiceOrbState) {
                    VoiceOrbState.IDLE -> "Tap the orb to speak (Hinglish / Hindi / English)"
                    VoiceOrbState.LISTENING -> "Listening... Tap orb again when done"
                    VoiceOrbState.THINKING -> "Munim is checking your GST ledger..."
                    VoiceOrbState.SPEAKING -> "Speaking reply... Tap orb to stop"
                },
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                color = when (state.voiceOrbState) {
                    VoiceOrbState.LISTENING -> MunimPalette.Vermilion
                    VoiceOrbState.SPEAKING -> MunimPalette.ForestAccent
                    else -> MunimPalette.InkSecondary
                },
                textAlign = TextAlign.Center
            )

            if (!state.voiceError.isNullOrBlank()) {
                Surface(
                    color = MunimPalette.VermilionSoft,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = state.voiceError,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MunimPalette.Vermilion,
                        modifier = Modifier.padding(10.dp)
                    )
                }
            }

            state.lastVoiceTurn?.let { turn ->
                ArchivalCard(
                    modifier = Modifier.fillMaxWidth(),
                    containerColor = MunimPalette.WarmBeigeBg
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            if (turn.toolUsed.isNotBlank()) {
                                Surface(
                                    color = MunimPalette.ForestSoftPass,
                                    shape = RoundedCornerShape(50),
                                    border = BorderStroke(1.dp, MunimPalette.ForestAccent.copy(alpha = 0.4f))
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.AutoAwesome,
                                            contentDescription = null,
                                            tint = MunimPalette.ForestGreen,
                                            modifier = Modifier.size(13.dp)
                                        )
                                        Text(
                                            text = "Tool: ${turn.toolUsed}",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MunimPalette.ForestGreen
                                        )
                                    }
                                }
                            }
                            if (state.voiceOrbState == VoiceOrbState.SPEAKING) {
                                Icon(
                                    imageVector = Icons.Rounded.VolumeUp,
                                    contentDescription = "Playing reply",
                                    tint = MunimPalette.ForestAccent,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }

                        if (turn.transcript.isNotBlank()) {
                            Text(
                                text = "You: \"${turn.transcript}\"",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MunimPalette.InkMuted
                            )
                        }

                        if (turn.replyText.isNotBlank()) {
                            Text(
                                text = turn.replyText,
                                style = MaterialTheme.typography.bodyLarge,
                                color = MunimPalette.InkPrimary
                            )
                        }

                        if (turn.citations.isNotEmpty()) {
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                turn.citations.forEach { citation ->
                                    AssistChip(
                                        onClick = { onOpenCitation(citation.invoiceId) },
                                        leadingIcon = {
                                            Icon(
                                                imageVector = Icons.Rounded.Description,
                                                contentDescription = null,
                                                tint = MunimPalette.ForestGreen,
                                                modifier = Modifier.size(14.dp)
                                            )
                                        },
                                        label = {
                                            Text(
                                                text = citation.label,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MunimPalette.ForestGreen
                                            )
                                        },
                                        colors = AssistChipDefaults.assistChipColors(
                                            containerColor = MunimPalette.CardSurface
                                        )
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "Quick Hinglish Voice Prompts",
                    style = MaterialTheme.typography.labelMedium,
                    color = MunimPalette.InkMuted
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    hinglishQuickVoiceChips.forEach { chip ->
                        AssistChip(
                            onClick = {
                                if (state.voiceOrbState != VoiceOrbState.THINKING) {
                                    onQuickAsk(chip)
                                }
                            },
                            label = {
                                Text(
                                    text = chip,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MunimPalette.ForestGreen
                                )
                            },
                            colors = AssistChipDefaults.assistChipColors(
                                containerColor = MunimPalette.WarmBeigeBg
                            ),
                            border = BorderStroke(1.dp, MunimPalette.WarmBorder)
                        )
                    }
                }
            }

            Spacer(Modifier.height(6.dp))
        }
    }
}
