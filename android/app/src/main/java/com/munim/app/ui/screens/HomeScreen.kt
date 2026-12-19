package com.munim.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Description
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.munim.app.data.InvoiceVerdict
import com.munim.app.ui.MunimUiState
import com.munim.app.ui.components.ArchivalCard
import com.munim.app.ui.components.MoneyMetricBlock
import com.munim.app.ui.components.VerdictStamp
import com.munim.app.ui.theme.MunimPalette
import com.munim.app.ui.theme.TabularMoneyStyle

private data class DemoSampleOption(
    val sampleId: String,
    val title: String,
    val subtitle: String,
    val accentColor: Color
)

private val demoSamples = listOf(
    DemoSampleOption(
        sampleId = "01-demo-trap-bad-gstin-duplicate",
        title = "60s Trap",
        subtitle = "Duplicate + GSTIN trap",
        accentColor = MunimPalette.Vermilion
    ),
    DemoSampleOption(
        sampleId = "02-clean-intrastate-gst",
        title = "Clean 18%",
        subtitle = "Compliant B2B bill",
        accentColor = MunimPalette.ForestAccent
    ),
    DemoSampleOption(
        sampleId = "04-trap-arithmetic-inflated",
        title = "Inflated",
        subtitle = "Math spike + ITC risk",
        accentColor = MunimPalette.Amber
    )
)

@Composable
fun HomeScreen(
    state: MunimUiState,
    onCaptureCamera: () -> Unit,
    onPickDocument: () -> Unit,
    onRunSample: (sampleId: String, label: String) -> Unit,
    onSeedSamples: () -> Unit,
    onRefresh: () -> Unit,
    onOpenInvoice: (InvoiceVerdict) -> Unit,
    modifier: Modifier = Modifier
) {
    val needsActionInvoices = state.invoices.filter { it.needsAction || it.isHold }
        .ifEmpty { state.invoices.take(5) }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(MunimPalette.WarmBeigeBg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = "MUNIM LEDGER",
                        style = MaterialTheme.typography.labelMedium,
                        color = MunimPalette.ForestGreen
                    )
                    Text(
                        text = "Audit & ITC Shield",
                        style = MaterialTheme.typography.headlineMedium,
                        color = MunimPalette.InkPrimary
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val isOnline = state.health?.ok == true
                    Surface(
                        color = if (isOnline) MunimPalette.ForestSoftPass else MunimPalette.ElevatedWarm,
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(1.dp, MunimPalette.WarmBorder)
                    ) {
                        Text(
                            text = if (isOnline) "● Live" else "○ Sync",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (isOnline) MunimPalette.ForestGreen else MunimPalette.InkMuted,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp)
                        )
                    }
                    IconButton(onClick = onRefresh) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = "Refresh",
                            tint = MunimPalette.ForestGreen
                        )
                    }
                }
            }
        }

        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(
                        Brush.linearGradient(
                            colors = listOf(MunimPalette.ForestGreen, MunimPalette.ForestDeep)
                        )
                    )
                    .padding(18.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Shield,
                            contentDescription = null,
                            tint = MunimPalette.OnDarkMuted,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = "PROTECTED BY MUNIM",
                            style = MaterialTheme.typography.labelMedium,
                            color = MunimPalette.OnDarkMuted
                        )
                    }

                    Text(
                        text = state.summary.savedByMunimFormatted.ifBlank { "₹0" },
                        style = TabularMoneyStyle.copy(fontSize = 34.sp),
                        color = Color.White
                    )

                    HorizontalDivider(color = Color.White.copy(alpha = 0.16f))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        MoneyMetricBlock(
                            label = "Eligible ITC",
                            value = state.summary.eligibleItcFormatted.ifBlank { "₹0" },
                            valueColor = Color(0xFFBBF7D0),
                            labelColor = MunimPalette.OnDarkMuted.copy(alpha = 0.8f),
                            modifier = Modifier.weight(1f)
                        )
                        MoneyMetricBlock(
                            label = "Blocked ITC",
                            value = state.summary.blockedItcFormatted.ifBlank { "₹0" },
                            valueColor = Color(0xFFFECACA),
                            labelColor = MunimPalette.OnDarkMuted.copy(alpha = 0.8f),
                            modifier = Modifier.weight(1f)
                        )
                        MoneyMetricBlock(
                            label = "Payables",
                            value = state.summary.pendingPayablesFormatted.ifBlank { "₹0" },
                            valueColor = Color.White,
                            labelColor = MunimPalette.OnDarkMuted.copy(alpha = 0.8f),
                            modifier = Modifier.weight(1f)
                        )
                    }
                }
            }
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Button(
                    onClick = onCaptureCamera,
                    enabled = !state.isAnalyzing,
                    modifier = Modifier
                        .weight(1f)
                        .height(54.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MunimPalette.ForestGreen,
                        contentColor = Color.White
                    )
                ) {
                    Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Scan Bill", style = MaterialTheme.typography.titleSmall)
                }

                OutlinedButton(
                    onClick = onPickDocument,
                    enabled = !state.isAnalyzing,
                    modifier = Modifier
                        .weight(1f)
                        .height(54.dp),
                    shape = RoundedCornerShape(14.dp),
                    border = BorderStroke(1.2.dp, MunimPalette.ForestGreen),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = MunimPalette.CardSurface,
                        contentColor = MunimPalette.ForestGreen
                    )
                ) {
                    Icon(Icons.Rounded.UploadFile, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Gallery / PDF", style = MaterialTheme.typography.titleSmall)
                }
            }
        }

        if (state.isAnalyzing) {
            item {
                ArchivalCard(
                    modifier = Modifier.fillMaxWidth(),
                    containerColor = MunimPalette.ForestSoftPass
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(22.dp),
                            strokeWidth = 2.5.dp,
                            color = MunimPalette.ForestGreen
                        )
                        Text(
                            text = state.bannerMessage ?: "Auditing invoice checks & GSTIN layers...",
                            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                            color = MunimPalette.ForestGreen
                        )
                    }
                }
            }
        }

        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Instant Demo Samples",
                        style = MaterialTheme.typography.titleMedium,
                        color = MunimPalette.InkPrimary
                    )
                    TextButton(onClick = onSeedSamples, enabled = !state.isLoading && !state.isAnalyzing) {
                        Text(
                            text = "Reset Demo",
                            style = MaterialTheme.typography.labelMedium,
                            color = MunimPalette.ForestAccent
                        )
                    }
                }

                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(demoSamples) { sample ->
                        ArchivalCard(
                            onClick = {
                                if (!state.isAnalyzing) {
                                    onRunSample(sample.sampleId, sample.title)
                                }
                            },
                            borderColor = sample.accentColor.copy(alpha = 0.45f),
                            modifier = Modifier.width(156.dp)
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Text(
                                    text = sample.title,
                                    style = MaterialTheme.typography.titleSmall,
                                    color = sample.accentColor
                                )
                                Text(
                                    text = sample.subtitle,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MunimPalette.InkSecondary,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Needs Action (${needsActionInvoices.size})",
                    style = MaterialTheme.typography.titleLarge,
                    color = MunimPalette.InkPrimary
                )
                if (state.isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp,
                        color = MunimPalette.ForestGreen
                    )
                }
            }
        }

        if (needsActionInvoices.isEmpty() && !state.isLoading) {
            item {
                ArchivalCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Description,
                            contentDescription = null,
                            tint = MunimPalette.InkMuted,
                            modifier = Modifier.size(32.dp)
                        )
                        Text(
                            text = "No bills pending review yet",
                            style = MaterialTheme.typography.titleMedium,
                            color = MunimPalette.InkPrimary
                        )
                        Text(
                            text = "Tap Scan Bill, pick a PDF/photo, or run 60s Trap above to see Munim's audit.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MunimPalette.InkSecondary
                        )
                    }
                }
            }
        } else {
            items(needsActionInvoices, key = { it.id.ifBlank { it.invoiceNumber + it.createdAt } }) { invoice ->
                InvoiceActionRow(
                    invoice = invoice,
                    onClick = { onOpenInvoice(invoice) }
                )
            }
        }

        item { Spacer(Modifier.height(84.dp)) }
    }
}

@Composable
private fun InvoiceActionRow(
    invoice: InvoiceVerdict,
    onClick: () -> Unit
) {
    ArchivalCard(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    VerdictStamp(verdict = invoice.verdict)
                    Text(
                        text = invoice.invoiceNumber,
                        style = MaterialTheme.typography.labelSmall,
                        color = MunimPalette.InkMuted
                    )
                }
                Text(
                    text = invoice.supplierName,
                    style = MaterialTheme.typography.titleMedium,
                    color = MunimPalette.InkPrimary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                val riskHint = if (invoice.amountAtRiskFormatted != "₹0" && invoice.amountAtRiskFormatted.isNotBlank()) {
                    "At Risk: ${invoice.amountAtRiskFormatted} • ${invoice.decision}"
                } else {
                    "ITC: ${invoice.eligibleItcFormatted} • ${invoice.decision}"
                }
                Text(
                    text = riskHint,
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (invoice.isHold) MunimPalette.Vermilion else MunimPalette.InkSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = invoice.totalFormatted,
                    style = TabularMoneyStyle.copy(fontSize = 16.sp),
                    color = MunimPalette.InkPrimary
                )
                Icon(
                    imageVector = Icons.Rounded.ChevronRight,
                    contentDescription = "Open verdict",
                    tint = MunimPalette.InkMuted
                )
            }
        }
    }
}
