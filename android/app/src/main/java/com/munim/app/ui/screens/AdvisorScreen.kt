package com.munim.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.munim.app.data.AdvisorChatMessage
import com.munim.app.data.AdvisorFigure
import com.munim.app.ui.MunimUiState
import com.munim.app.ui.components.ArchivalCard
import com.munim.app.ui.components.MoneyMetricBlock
import com.munim.app.ui.theme.MunimPalette
import com.munim.app.ui.theme.TabularMoneyStyle

private val quickAdvisorChips = listOf(
    "Total ITC blocked kitna hai?",
    "Which bills are duplicate or on HOLD?",
    "Summarize supplier risk & pending payables",
    "Kaunse vendor ka rate spike hua hai?"
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AdvisorScreen(
    state: MunimUiState,
    onAskQuestion: (String) -> Unit,
    onOpenCitation: (invoiceId: String) -> Unit,
    modifier: Modifier = Modifier
) {
    var input by remember { mutableStateOf("") }
    val listState = rememberLazyListState()

    LaunchedEffect(state.advisorMessages.size) {
        if (state.advisorMessages.isNotEmpty()) {
            listState.animateScrollToItem(state.advisorMessages.lastIndex)
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MunimPalette.WarmBeigeBg)
    ) {
        // Header + Deterministic Figures Strip
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Icon(
                    imageVector = Icons.Rounded.AutoAwesome,
                    contentDescription = null,
                    tint = MunimPalette.ForestGreen
                )
                Column {
                    Text(
                        text = "MUNIM ADVISOR",
                        style = MaterialTheme.typography.labelMedium,
                        color = MunimPalette.ForestGreen
                    )
                    Text(
                        text = "Multi-Bill Ledger Q&A",
                        style = MaterialTheme.typography.headlineSmall,
                        color = MunimPalette.InkPrimary
                    )
                }
            }

            // Deterministic workspace figures strip
            val latestFigures = state.advisorMessages
                .lastOrNull { !it.isUser && it.figures.isNotEmpty() }
                ?.figures
                ?.ifEmpty { null }
                ?: listOf(
                    AdvisorFigure("Protected", state.summary.savedByMunimFormatted),
                    AdvisorFigure("Eligible ITC", state.summary.eligibleItcFormatted),
                    AdvisorFigure("Blocked ITC", state.summary.blockedItcFormatted),
                    AdvisorFigure("Payables", state.summary.pendingPayablesFormatted)
                )

            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(latestFigures) { fig ->
                    ArchivalCard(
                        containerColor = MunimPalette.CardSurface,
                        borderColor = MunimPalette.WarmBorder
                    ) {
                        MoneyMetricBlock(
                            label = fig.label,
                            value = fig.value.ifBlank { "₹0" },
                            valueColor = MunimPalette.ForestGreen,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                        )
                    }
                }
            }

            // Quick Hindi/English Chips
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(quickAdvisorChips) { chip ->
                    AssistChip(
                        onClick = { if (!state.isAdvisorThinking) onAskQuestion(chip) },
                        label = {
                            Text(
                                text = chip,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MunimPalette.ForestGreen
                            )
                        },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = MunimPalette.CardSurface
                        ),
                        border = BorderStroke(1.dp, MunimPalette.WarmBorder)
                    )
                }
            }
        }

        // Chat Transcript
        LazyColumn(
            state = listState,
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            items(state.advisorMessages, key = { it.id }) { msg ->
                AdvisorBubble(
                    message = msg,
                    onOpenCitation = onOpenCitation
                )
            }

            if (state.isAdvisorThinking) {
                item {
                    ArchivalCard(modifier = Modifier.fillMaxWidth(0.7f)) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                                color = MunimPalette.ForestGreen
                            )
                            Text(
                                text = "Checking ledger & citations...",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MunimPalette.InkSecondary
                            )
                        }
                    }
                }
            }
        }

        // Composer Bar
        Surface(
            color = MunimPalette.CardSurface,
            border = BorderStroke(1.dp, MunimPalette.WarmBorder)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 78.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = input,
                    onValueChange = { input = it },
                    placeholder = { Text("Ask in Hindi, Hinglish, or English...") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(
                        onSend = {
                            if (input.isNotBlank() && !state.isAdvisorThinking) {
                                val q = input
                                input = ""
                                onAskQuestion(q)
                            }
                        }
                    ),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = MunimPalette.ForestGreen,
                        unfocusedBorderColor = MunimPalette.WarmBorder,
                        focusedContainerColor = MunimPalette.WarmBeigeBg,
                        unfocusedContainerColor = MunimPalette.WarmBeigeBg
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f)
                )

                FilledIconButton(
                    onClick = {
                        if (input.isNotBlank() && !state.isAdvisorThinking) {
                            val q = input
                            input = ""
                            onAskQuestion(q)
                        }
                    },
                    enabled = input.isNotBlank() && !state.isAdvisorThinking,
                    colors = IconButtonDefaults.filledIconButtonColors(
                        containerColor = MunimPalette.ForestGreen,
                        contentColor = Color.White
                    ),
                    modifier = Modifier.size(48.dp)
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send")
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AdvisorBubble(
    message: AdvisorChatMessage,
    onOpenCitation: (String) -> Unit
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = if (message.isUser) Alignment.End else Alignment.Start
    ) {
        val bg = if (message.isUser) MunimPalette.ForestGreen else MunimPalette.CardSurface
        val fg = if (message.isUser) Color.White else MunimPalette.InkPrimary
        val border = if (message.isUser) MunimPalette.ForestGreen else MunimPalette.WarmBorder

        Surface(
            color = bg,
            shape = RoundedCornerShape(
                topStart = 16.dp,
                topEnd = 16.dp,
                bottomStart = if (message.isUser) 16.dp else 4.dp,
                bottomEnd = if (message.isUser) 4.dp else 16.dp
            ),
            border = BorderStroke(1.dp, border),
            modifier = Modifier.fillMaxWidth(0.9f)
        ) {
            Column(
                modifier = Modifier.padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = message.text,
                    style = MaterialTheme.typography.bodyLarge,
                    color = fg
                )

                if (!message.isUser && message.figures.isNotEmpty()) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        message.figures.forEach { fig ->
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(MunimPalette.ElevatedWarm)
                                    .padding(horizontal = 8.dp, vertical = 4.dp)
                            ) {
                                Text(
                                    text = "${fig.label}: ${fig.value}",
                                    style = TabularMoneyStyle.copy(fontSize = 12.sp, fontWeight = FontWeight.SemiBold),
                                    color = MunimPalette.ForestGreen
                                )
                            }
                        }
                    }
                }

                if (!message.isUser && message.citations.isNotEmpty()) {
                    Text(
                        text = "Referenced Bills (tap to inspect)",
                        style = MaterialTheme.typography.labelSmall,
                        color = MunimPalette.InkMuted
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        message.citations.forEach { citation ->
                            AssistChip(
                                onClick = { onOpenCitation(citation.invoiceId) },
                                leadingIcon = {
                                    Icon(
                                        imageVector = Icons.Rounded.Description,
                                        contentDescription = null,
                                        tint = MunimPalette.ForestGreen,
                                        modifier = Modifier.size(15.dp)
                                    )
                                },
                                label = {
                                    Text(
                                        text = buildString {
                                            append(citation.label)
                                            if (citation.supplierName.isNotBlank()) {
                                                append(" • ${citation.supplierName}")
                                            }
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MunimPalette.ForestGreen
                                    )
                                },
                                colors = AssistChipDefaults.assistChipColors(
                                    containerColor = MunimPalette.ForestSoftPass.copy(alpha = 0.7f)
                                ),
                                border = BorderStroke(1.dp, MunimPalette.ForestAccent.copy(alpha = 0.4f))
                            )
                        }
                    }
                }

                if (!message.isUser && message.source.isNotBlank()) {
                    Text(
                        text = "Source: ${message.source}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MunimPalette.InkMuted
                    )
                }
            }
        }
    }
}
