package com.munim.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.munim.app.data.InvoiceVerdict
import com.munim.app.data.SupplierSummary
import com.munim.app.ui.MunimUiState
import com.munim.app.ui.components.ArchivalCard
import com.munim.app.ui.components.MoneyMetricBlock
import com.munim.app.ui.components.VerdictStamp
import com.munim.app.ui.theme.MunimPalette
import com.munim.app.ui.theme.TabularMoneyStyle

private enum class LedgerFilter(val label: String) {
    ALL("All"),
    NEEDS_ACTION("Needs Action"),
    HOLD("HOLD"),
    SAFE("SAFE"),
    APPROVED("Approved"),
    REJECTED("Rejected")
}

@Composable
fun LedgerScreen(
    state: MunimUiState,
    onOpenInvoice: (InvoiceVerdict) -> Unit,
    modifier: Modifier = Modifier
) {
    var selectedFilter by remember { mutableStateOf(LedgerFilter.ALL) }
    var searchQuery by remember { mutableStateOf("") }

    val filteredInvoices = remember(state.invoices, selectedFilter, searchQuery) {
        state.invoices.filter { inv ->
            val matchesFilter = when (selectedFilter) {
                LedgerFilter.ALL -> true
                LedgerFilter.NEEDS_ACTION -> inv.needsAction
                LedgerFilter.HOLD -> inv.isHold
                LedgerFilter.SAFE -> inv.isSafe
                LedgerFilter.APPROVED -> inv.decision.equals("APPROVED", ignoreCase = true)
                LedgerFilter.REJECTED -> inv.decision.equals("REJECTED", ignoreCase = true)
            }
            val q = searchQuery.trim()
            val matchesQuery = q.isBlank() ||
                inv.supplierName.contains(q, ignoreCase = true) ||
                inv.invoiceNumber.contains(q, ignoreCase = true) ||
                inv.supplierGstin.contains(q, ignoreCase = true)
            matchesFilter && matchesQuery
        }
    }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(MunimPalette.WarmBeigeBg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = "AUDIT LEDGER",
                    style = MaterialTheme.typography.labelMedium,
                    color = MunimPalette.ForestGreen
                )
                Text(
                    text = "All Uploaded Bills (${filteredInvoices.size})",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MunimPalette.InkPrimary
                )
            }
        }

        item {
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                leadingIcon = {
                    Icon(Icons.Rounded.Search, contentDescription = null, tint = MunimPalette.InkMuted)
                },
                placeholder = { Text("Search vendor, invoice #, or GSTIN") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = MunimPalette.ForestGreen,
                    unfocusedBorderColor = MunimPalette.WarmBorder,
                    focusedContainerColor = MunimPalette.CardSurface,
                    unfocusedContainerColor = MunimPalette.CardSurface
                ),
                modifier = Modifier.fillMaxWidth()
            )
        }

        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(LedgerFilter.entries) { filter ->
                    val isSelected = selectedFilter == filter
                    FilterChip(
                        selected = isSelected,
                        onClick = { selectedFilter = filter },
                        label = { Text(filter.label) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MunimPalette.ForestGreen,
                            selectedLabelColor = Color.White,
                            containerColor = MunimPalette.CardSurface,
                            labelColor = MunimPalette.InkSecondary
                        ),
                        border = BorderStroke(1.dp, MunimPalette.WarmBorder)
                    )
                }
            }
        }

        if (filteredInvoices.isEmpty()) {
            item {
                ArchivalCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = "No matching bills in ledger",
                            style = MaterialTheme.typography.titleMedium,
                            color = MunimPalette.InkPrimary
                        )
                        Text(
                            text = "Try clearing filters or upload a new bill from Home.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MunimPalette.InkSecondary
                        )
                    }
                }
            }
        } else {
            items(filteredInvoices, key = { it.id.ifBlank { it.invoiceNumber + it.createdAt } }) { invoice ->
                ArchivalCard(
                    onClick = { onOpenInvoice(invoice) },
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
                                Surface(
                                    color = MunimPalette.ElevatedWarm,
                                    shape = RoundedCornerShape(6.dp)
                                ) {
                                    Text(
                                        text = invoice.decision,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MunimPalette.InkSecondary,
                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                    )
                                }
                            }
                            Text(
                                text = invoice.supplierName,
                                style = MaterialTheme.typography.titleMedium,
                                color = MunimPalette.InkPrimary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "${invoice.invoiceDate.ifBlank { "Recent" }} • Eligible ITC ${invoice.eligibleItcFormatted}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MunimPalette.InkSecondary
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
                                contentDescription = null,
                                tint = MunimPalette.InkMuted
                            )
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(84.dp)) }
    }
}

@Composable
fun VendorsScreen(
    state: MunimUiState,
    onSelectSupplierFilter: (SupplierSummary) -> Unit,
    modifier: Modifier = Modifier
) {
    val suppliers = remember(state.summary.suppliers, state.invoices) {
        if (state.summary.suppliers.isNotEmpty()) {
            state.summary.suppliers
        } else {
            state.invoices
                .groupBy { it.supplierName.ifBlank { "Unknown Vendor" } }
                .entries
                .mapIndexed { idx, (name, invs) ->
                    val first = invs.first()
                    SupplierSummary(
                        id = "derived_$idx",
                        name = name,
                        gstin = first.supplierGstin,
                        invoiceCount = invs.size,
                        avgBillFormatted = first.totalFormatted,
                        totalPaidFormatted = first.totalFormatted,
                        flagCount = invs.count { it.isHold },
                        lastVerdict = first.verdict,
                        notes = if (invs.any { it.duplicateProof != null }) "Duplicate bill history detected" else "Tracked in Munim ledger"
                    )
                }
        }
    }

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(MunimPalette.WarmBeigeBg),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = "SUPPLIER MEMORY",
                    style = MaterialTheme.typography.labelMedium,
                    color = MunimPalette.ForestGreen
                )
                Text(
                    text = "Vendors & Rate History (${suppliers.size})",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MunimPalette.InkPrimary
                )
            }
        }

        if (suppliers.isEmpty()) {
            item {
                ArchivalCard(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Storefront,
                            contentDescription = null,
                            tint = MunimPalette.InkMuted,
                            modifier = Modifier.size(32.dp)
                        )
                        Text(
                            text = "No vendor memory recorded yet",
                            style = MaterialTheme.typography.titleMedium,
                            color = MunimPalette.InkPrimary
                        )
                        Text(
                            text = "Analyze or seed sample bills to build vendor baselines.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MunimPalette.InkSecondary
                        )
                    }
                }
            }
        } else {
            items(suppliers, key = { it.id.ifBlank { it.name } }) { supplier ->
                ArchivalCard(
                    onClick = { onSelectSupplierFilter(supplier) },
                    modifier = Modifier.fillMaxWidth(),
                    borderColor = if (supplier.flagCount > 0) MunimPalette.Amber.copy(alpha = 0.5f) else MunimPalette.WarmBorder
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Top
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = supplier.name,
                                    style = MaterialTheme.typography.titleLarge,
                                    color = MunimPalette.InkPrimary
                                )
                                if (supplier.gstin.isNotBlank()) {
                                    Text(
                                        text = "GSTIN: ${supplier.gstin}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MunimPalette.InkMuted
                                    )
                                }
                            }
                            if (supplier.flagCount > 0) {
                                Surface(
                                    color = MunimPalette.VermilionSoft,
                                    shape = RoundedCornerShape(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Icon(
                                            imageVector = Icons.Rounded.Warning,
                                            contentDescription = null,
                                            tint = MunimPalette.Vermilion,
                                            modifier = Modifier.size(14.dp)
                                        )
                                        Text(
                                            text = "${supplier.flagCount} Flags",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MunimPalette.Vermilion
                                        )
                                    }
                                }
                            } else {
                                VerdictStamp(verdict = supplier.lastVerdict)
                            }
                        }

                        HorizontalDivider(color = MunimPalette.WarmBorder)

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            MoneyMetricBlock(
                                label = "Avg Bill",
                                value = supplier.avgBillFormatted,
                                modifier = Modifier.weight(1f)
                            )
                            MoneyMetricBlock(
                                label = "Total Paid",
                                value = supplier.totalPaidFormatted,
                                valueColor = MunimPalette.ForestGreen,
                                modifier = Modifier.weight(1f)
                            )
                            MoneyMetricBlock(
                                label = "Bills",
                                value = supplier.invoiceCount.toString(),
                                modifier = Modifier.weight(0.6f)
                            )
                        }

                        if (supplier.notes.isNotBlank()) {
                            Text(
                                text = supplier.notes,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MunimPalette.InkSecondary
                            )
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(84.dp)) }
    }
}
