package com.munim.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.munim.app.ui.theme.MunimPalette
import com.munim.app.ui.theme.TabularMoneyStyle

@Composable
fun ArchivalCard(
    modifier: Modifier = Modifier,
    containerColor: Color = MunimPalette.CardSurface,
    borderColor: Color = MunimPalette.WarmBorder,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    if (onClick != null) {
        Card(
            onClick = onClick,
            modifier = modifier,
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = containerColor),
            border = BorderStroke(1.dp, borderColor),
            elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
            content = content
        )
    } else {
        Card(
            modifier = modifier,
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(containerColor = containerColor),
            border = BorderStroke(1.dp, borderColor),
            elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
            content = content
        )
    }
}

@Composable
fun VerdictStamp(
    verdict: String,
    modifier: Modifier = Modifier
) {
    val upper = verdict.uppercase()
    val (bg, fg, border) = when {
        upper == "SAFE" || upper == "PASS" || upper == "CLEAN" || upper == "APPROVED" ->
            Triple(MunimPalette.ForestSoftPass, MunimPalette.ForestGreen, MunimPalette.ForestAccent)
        upper == "WARN" || upper == "MEDIUM" || upper == "REVIEW" ->
            Triple(MunimPalette.AmberSoft, MunimPalette.Amber, MunimPalette.Amber)
        else ->
            Triple(MunimPalette.VermilionSoft, MunimPalette.Vermilion, MunimPalette.Vermilion)
    }

    Box(
        modifier = modifier
            .clip(RoundedCornerShape(8.dp))
            .background(bg)
            .border(1.5.dp, border, RoundedCornerShape(8.dp))
            .padding(horizontal = 10.dp, vertical = 4.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = upper,
            style = MaterialTheme.typography.labelMedium.copy(
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 1.1.sp
            ),
            color = fg
        )
    }
}

@Composable
fun CheckStatusPill(
    status: String,
    modifier: Modifier = Modifier
) {
    val upper = status.uppercase()
    val (bg, fg) = when (upper) {
        "PASS", "SAFE", "OK" -> MunimPalette.ForestSoftPass to MunimPalette.ForestGreen
        "WARN", "WARNING", "MEDIUM" -> MunimPalette.AmberSoft to MunimPalette.Amber
        else -> MunimPalette.VermilionSoft to MunimPalette.Vermilion
    }

    Box(
        modifier = modifier
            .clip(RoundedCornerShape(6.dp))
            .background(bg)
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Text(
            text = upper,
            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
            color = fg
        )
    }
}

@Composable
fun MoneyMetricBlock(
    label: String,
    value: String,
    valueColor: Color = MunimPalette.InkPrimary,
    labelColor: Color = MunimPalette.InkMuted,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelMedium,
            color = labelColor
        )
        Text(
            text = value,
            style = TabularMoneyStyle.copy(fontSize = 16.sp),
            color = valueColor
        )
    }
}
