package com.munim.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object MunimPalette {
    val WarmBeigeBg = Color(0xFFF5EFE6)
    val CardSurface = Color(0xFFFBF8F3)
    val WarmBorder = Color(0xFFEAE0CE)
    val ElevatedWarm = Color(0xFFF0E7D8)

    val ForestGreen = Color(0xFF14532D)
    val ForestAccent = Color(0xFF15803D)
    val ForestSoftPass = Color(0xFFDCFCE7)
    val ForestDeep = Color(0xFF0D3B20)

    val Vermilion = Color(0xFFC2352B)
    val VermilionSoft = Color(0xFFFEE2E2)

    val Amber = Color(0xFFB45309)
    val AmberSoft = Color(0xFFFEF3C7)

    val InkPrimary = Color(0xFF1C1917)
    val InkSecondary = Color(0xFF57534E)
    val InkMuted = Color(0xFF78716C)
    val OnDarkMuted = Color(0xFFD1FAE5)
}

private val MunimLightColorScheme = lightColorScheme(
    primary = MunimPalette.ForestGreen,
    onPrimary = Color.White,
    primaryContainer = MunimPalette.ForestSoftPass,
    onPrimaryContainer = MunimPalette.ForestGreen,
    secondary = MunimPalette.ForestAccent,
    onSecondary = Color.White,
    secondaryContainer = MunimPalette.ElevatedWarm,
    onSecondaryContainer = MunimPalette.InkPrimary,
    tertiary = MunimPalette.Amber,
    onTertiary = Color.White,
    tertiaryContainer = MunimPalette.AmberSoft,
    onTertiaryContainer = MunimPalette.Amber,
    error = MunimPalette.Vermilion,
    onError = Color.White,
    errorContainer = MunimPalette.VermilionSoft,
    onErrorContainer = MunimPalette.Vermilion,
    background = MunimPalette.WarmBeigeBg,
    onBackground = MunimPalette.InkPrimary,
    surface = MunimPalette.CardSurface,
    onSurface = MunimPalette.InkPrimary,
    surfaceVariant = MunimPalette.ElevatedWarm,
    onSurfaceVariant = MunimPalette.InkSecondary,
    outline = MunimPalette.WarmBorder,
    outlineVariant = MunimPalette.WarmBorder
)

val MunimTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 30.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.5).sp
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 30.sp
    ),
    headlineSmall = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 18.sp,
        lineHeight = 24.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp
    ),
    titleSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 18.sp
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 22.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 19.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.4.sp
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp,
        fontFeatureSettings = "tnum"
    )
)

val TabularMoneyStyle = TextStyle(
    fontFamily = FontFamily.Monospace,
    fontWeight = FontWeight.Bold,
    fontFeatureSettings = "tnum"
)

@Composable
fun MunimTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = MunimLightColorScheme,
        typography = MunimTypography,
        content = content
    )
}
