#!/usr/bin/env python3
"""Generate looping SMIL-animated SVGs for Munim's README.

Uses only the Python standard library (zero external packages).
Outputs:
  - docs/media/hero-check.svg
  - docs/media/checks.svg
  - docs/media/voice-approve.svg
"""

from __future__ import annotations

from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

MEDIA_DIR = Path(__file__).resolve().parent

W = 880
H = 460

FONT_SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"
FONT_MONO = "ui-monospace,SFMono-Regular,Menlo,monospace"


def esc(text: str) -> str:
    """XML-escape text content safely."""
    return xml_escape(text, {'"': "&quot;", "'": "&apos;"})


def kt(times: list[float], dur: float) -> str:
    """Format strictly monotonic keyTimes from seconds in [0, dur]."""
    fracs = [round(t / dur, 4) for t in times]
    if fracs[0] != 0.0:
        raise ValueError(f"keyTimes must start at 0: {fracs}")
    if fracs[-1] != 1.0:
        raise ValueError(f"keyTimes must end at 1: {fracs}")
    for i in range(1, len(fracs)):
        if fracs[i] <= fracs[i - 1]:
            raise ValueError(f"keyTimes must be strictly monotonic: {fracs}")
    return ";".join(f"{f:g}" for f in fracs)


def anim(
    attr: str,
    values: list[str | int | float],
    times: list[float],
    dur: float,
    extra: str = "",
) -> str:
    """Build a valid looping SMIL <animate> tag."""
    if len(values) != len(times):
        raise ValueError(f"values ({len(values)}) != times ({len(times)})")
    val_str = ";".join(str(v) for v in values)
    kt_str = kt(times, dur)
    tail = f" {extra}" if extra else ""
    return (
        f'<animate attributeName="{attr}" values="{val_str}" '
        f'keyTimes="{kt_str}" dur="{dur:g}s" repeatCount="indefinite"{tail}/>'
    )


def anim_transform(
    kind: str,
    values: list[str],
    times: list[float],
    dur: float,
    extra: str = "",
) -> str:
    """Build a valid looping SMIL <animateTransform> tag."""
    if len(values) != len(times):
        raise ValueError(f"values ({len(values)}) != times ({len(times)})")
    val_str = ";".join(values)
    kt_str = kt(times, dur)
    tail = f" {extra}" if extra else ""
    return (
        f'<animateTransform attributeName="transform" type="{kind}" '
        f'values="{val_str}" keyTimes="{kt_str}" dur="{dur:g}s" '
        f'repeatCount="indefinite"{tail}/>'
    )


def reveal_opacity(
    start: float,
    fade_in: float,
    fade_out_start: float,
    fade_out_end: float,
    dur: float,
    peak: float = 1.0,
) -> str:
    """Fade an element in at `start` and smoothly reset before loop end."""
    t_pre = max(0.001, start - 0.01)
    t_in = start + fade_in
    if t_in >= fade_out_start:
        raise ValueError("fade_in overlaps fade_out_start")
    return anim(
        "opacity",
        [0, 0, peak, peak, 0, 0],
        [0.0, t_pre, t_in, fade_out_start, fade_out_end, dur],
        dur,
    )


def window_opacity(
    start: float,
    end: float,
    dur: float,
    ramp: float = 0.2,
    peak: float = 1.0,
) -> str:
    """Visible only between start and end, with smooth ramps."""
    if start <= 0.0:
        return anim(
            "opacity",
            [peak, peak, 0, 0],
            [0.0, end - ramp, end, dur],
            dur,
        )
    return anim(
        "opacity",
        [0, 0, peak, peak, 0, 0],
        [0.0, start, start + ramp, end - ramp, end, dur],
        dur,
    )


def equalizer_bars(
    x0: float,
    y_mid: float,
    count: int,
    bar_w: float,
    gap: float,
    max_h: float,
    color: str,
    active_start: float,
    active_end: float,
    dur: float,
) -> str:
    """Animated audio equalizer bars active during [active_start, active_end]."""
    out = []
    patterns = [
        [0.25, 0.9, 0.4, 1.0, 0.35, 0.85, 0.25],
        [0.4, 0.65, 1.0, 0.45, 0.95, 0.5, 0.3],
        [0.3, 1.0, 0.55, 0.85, 0.35, 0.95, 0.3],
        [0.5, 0.4, 0.95, 0.5, 1.0, 0.45, 0.25],
        [0.25, 0.8, 0.35, 0.9, 0.5, 0.75, 0.25],
    ]
    for i in range(count):
        pat = patterns[i % len(patterns)]
        bx = x0 + i * (bar_w + gap)
        step = (active_end - active_start) / (len(pat) - 1)
        h_vals: list[str | int | float] = [round(max_h * 0.22, 1)]
        y_vals: list[str | int | float] = [round(y_mid - max_h * 0.11, 1)]
        times: list[float] = [0.0]
        if active_start > 0.05:
            h_vals.append(round(max_h * 0.22, 1))
            y_vals.append(round(y_mid - max_h * 0.11, 1))
            times.append(round(active_start - 0.05, 3))
        for j, frac in enumerate(pat):
            hh = round(max_h * frac, 1)
            yy = round(y_mid - hh / 2.0, 1)
            h_vals.append(hh)
            y_vals.append(yy)
            times.append(round(active_start + j * step, 3))
        if active_end < dur - 0.05:
            h_vals.append(round(max_h * 0.22, 1))
            y_vals.append(round(y_mid - max_h * 0.11, 1))
            times.append(round(active_end + 0.05, 3))
        h_vals.append(round(max_h * 0.22, 1))
        y_vals.append(round(y_mid - max_h * 0.11, 1))
        times.append(dur)

        init_h = round(max_h * 0.22, 1)
        init_y = round(y_mid - init_h / 2.0, 1)
        out.append(
            f'<rect x="{bx:.1f}" y="{init_y:.1f}" width="{bar_w:.1f}" height="{init_h:.1f}" '
            f'rx="{bar_w / 2:.1f}" fill="{color}">'
            f'{anim("height", h_vals, times, dur)}'
            f'{anim("y", y_vals, times, dur)}'
            f"</rect>"
        )
    return "\n    ".join(out)


def shell_frame(
    title: str,
    desc: str,
    defs_extra: str,
    topbar_inner: str,
    body_inner: str,
    footer_text: str,
    clip_id: str,
) -> str:
    """Wrap scene inside Munim's sleek dark bezel and crisp paper-white viewport."""
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="{esc(title)}">
  <title>{esc(title)}</title>
  <desc>{esc(desc)}</desc>
  <defs>
    <clipPath id="{clip_id}">
      <rect x="18" y="18" width="844" height="424" rx="16"/>
    </clipPath>
    <linearGradient id="bezelGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="100%" stop-color="#0f172a"/>
    </linearGradient>
    <filter id="cardShadow" x="-4%" y="-4%" width="108%" height="112%">
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#0f172a" flood-opacity="0.05"/>
    </filter>
    {defs_extra}
  </defs>

  <!-- Outer dark tablet bezel -->
  <rect x="6" y="6" width="868" height="448" rx="28" fill="url(#bezelGrad)" stroke="#334155" stroke-width="1.2"/>
  <rect x="14" y="14" width="852" height="432" rx="20" fill="#020617" opacity="0.5"/>

  <!-- Inner clipped application viewport -->
  <g clip-path="url(#{clip_id})" font-family="{FONT_SANS}">
    <rect x="18" y="18" width="844" height="424" fill="#fbfaf6"/>

    <!-- Top navigation bar -->
    <rect x="18" y="18" width="844" height="39" fill="#ffffff"/>
    <line x1="18" y1="57" x2="862" y2="57" stroke="#e2e8f0" stroke-width="1"/>
    {topbar_inner}

    <!-- Main scene content -->
    {body_inner}

    <!-- Footer caption bar -->
    <rect x="18" y="414" width="844" height="28" fill="#f4f2ec"/>
    <line x1="18" y1="414" x2="862" y2="414" stroke="#e2e8f0" stroke-width="1"/>
    <text x="440" y="432" text-anchor="middle" font-size="11" font-weight="500" fill="#475569">{esc(footer_text)}</text>
  </g>
</svg>
"""


def brand_mark(x: float = 32, y: float = 26) -> str:
    """Crisp ₹ Munim brand lockup for the top bar."""
    return f"""
    <g>
      <rect x="{x}" y="{y}" width="22" height="22" rx="6" fill="#0f172a"/>
      <text x="{x + 11}" y="{y + 15.5}" text-anchor="middle" font-size="13" font-weight="700" fill="#ffffff">&#8377;</text>
      <text x="{x + 30}" y="{y + 15.5}" font-size="14" font-weight="700" fill="#0f172a" letter-spacing="-0.2">Munim</text>
    </g>"""


# ---------------------------------------------------------------------------
# SVG 1: hero-check.svg (dur="12s")
# ---------------------------------------------------------------------------
def build_hero_check() -> str:
    dur = 12.0
    fo_s, fo_e = 11.1, 11.7

    defs_extra = """
    <clipPath id="invoiceClip">
      <rect x="32" y="66" width="386" height="340" rx="12"/>
    </clipPath>
    <linearGradient id="scanBeamGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#3b82f6" stop-opacity="0"/>
      <stop offset="55%" stop-color="#3b82f6" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#2563eb" stop-opacity="0.45"/>
    </linearGradient>"""

    # Top bar: brand, Upload/Verify/Voice pills, status pill, purple mic icon
    topbar = f"""{brand_mark(32, 26)}
    <!-- Mode pills -->
    <g font-size="10.5" font-weight="600">
      <rect x="136" y="26" width="54" height="22" rx="11" fill="#f1f5f9"/>
      <text x="163" y="40.5" text-anchor="middle" fill="#475569">Upload</text>

      <rect x="196" y="26" width="54" height="22" rx="11" fill="#0f172a"/>
      <text x="223" y="40.5" text-anchor="middle" fill="#ffffff">Verify</text>

      <!-- Voice pill highlights purple during voice reply -->
      <rect x="256" y="26" width="52" height="22" rx="11" fill="#f1f5f9"/>
      <text x="282" y="40.5" text-anchor="middle" fill="#475569">Voice</text>
      <g opacity="0">
        {window_opacity(6.0, 8.7, dur, ramp=0.2)}
        <rect x="256" y="26" width="52" height="22" rx="11" fill="#7c3aed"/>
        <text x="282" y="40.5" text-anchor="middle" fill="#ffffff">Voice</text>
      </g>
    </g>

    <!-- Dynamic status pill -->
    <g font-size="10.5" font-weight="600">
      <!-- Phase 1: Scanning -->
      <g>
        {window_opacity(0.0, 2.2, dur, ramp=0.18)}
        <rect x="614" y="26" width="196" height="22" rx="11" fill="#eff6ff" stroke="#bfdbfe"/>
        <circle cx="628" cy="37" r="3.5" fill="#2563eb"/>
        <text x="638" y="40.5" fill="#1d4ed8">Gemini Vision extracting...</text>
      </g>
      <!-- Phase 2: Checking -->
      <g opacity="0">
        {window_opacity(2.1, 5.5, dur, ramp=0.18)}
        <rect x="614" y="26" width="196" height="22" rx="11" fill="#eef2ff" stroke="#c7d2fe"/>
        <circle cx="628" cy="37" r="3.5" fill="#4f46e5"/>
        <text x="638" y="40.5" fill="#3730a3">Code verifying in paise...</text>
      </g>
      <!-- Phase 3: High risk -->
      <g opacity="0">
        {window_opacity(5.4, 8.95, dur, ramp=0.18)}
        <rect x="614" y="26" width="196" height="22" rx="11" fill="#fef2f2" stroke="#fecaca"/>
        <circle cx="628" cy="37" r="3.5" fill="#dc2626"/>
        <text x="638" y="40.5" fill="#991b1b">HIGH RISK &#183; 2 red flags</text>
      </g>
      <!-- Phase 4: Rejected -->
      <g opacity="0">
        {window_opacity(8.85, 11.75, dur, ramp=0.2)}
        <rect x="614" y="26" width="196" height="22" rx="11" fill="#f1f5f9" stroke="#cbd5e1"/>
        <circle cx="628" cy="37" r="3.5" fill="#0f172a"/>
        <text x="638" y="40.5" fill="#0f172a">Rejected &#183; Audit saved</text>
      </g>
    </g>

    <!-- Purple mic icon -->
    <g>
      <circle cx="834" cy="37" r="12" fill="#f5f3ff" stroke="#ddd6fe">
        {anim("r", [12, 12, 15, 12, 15, 12, 12], [0.0, 6.1, 6.7, 7.3, 7.9, 8.6, dur], dur)}
      </circle>
      <rect x="831" y="30.5" width="6" height="9" rx="3" fill="#7c3aed"/>
      <path d="M828.5 36.5 A5.5 5.5 0 0 0 839.5 36.5" fill="none" stroke="#7c3aed" stroke-width="1.5" stroke-linecap="round"/>
      <line x1="834" y1="42" x2="834" y2="44.5" stroke="#7c3aed" stroke-width="1.5" stroke-linecap="round"/>
    </g>"""

    # Left pane: Indian GST Tax Invoice card
    invoice_pane = f"""
    <!-- Left Pane: Indian GST Tax Invoice -->
    <g filter="url(#cardShadow)">
      <rect x="32" y="66" width="386" height="340" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <g clip-path="url(#invoiceClip)">
      <!-- Header strip -->
      <rect x="32" y="66" width="386" height="48" fill="#f8fafc"/>
      <line x1="32" y1="114" x2="418" y2="114" stroke="#e2e8f0" stroke-width="1"/>
      <text x="46" y="82" font-size="9.5" font-weight="700" fill="#64748b" letter-spacing="0.6">TAX INVOICE &#183; ORIGINAL</text>
      <text x="46" y="102" font-size="15.5" font-weight="700" fill="#0f172a">Shree Balaji Traders</text>
      <text x="404" y="82" text-anchor="end" font-size="10" font-weight="600" fill="#475569">Delhi (07)</text>
      <text x="404" y="100" text-anchor="end" font-size="9.5" fill="#64748b">Intra-State GST</text>

      <!-- GSTIN & Invoice metadata -->
      <text x="46" y="135" font-size="10.5" fill="#64748b">GSTIN:</text>
      <text x="89" y="135" font-family="{FONT_MONO}" font-size="11.5" font-weight="700" fill="#0f172a">07AABCS1429B1Z3</text>
      <text x="404" y="135" text-anchor="end" font-family="{FONT_MONO}" font-size="10.5" fill="#475569">18 Dec 2026</text>

      <text x="46" y="157" font-size="10.5" fill="#64748b">Invoice #:</text>
      <text x="108" y="157" font-family="{FONT_MONO}" font-size="11.5" font-weight="700" fill="#0f172a">INV-2026-0418</text>
      <text x="404" y="157" text-anchor="end" font-size="10" fill="#64748b">Place: Delhi (07)</text>

      <line x1="46" y1="170" x2="404" y2="170" stroke="#e2e8f0" stroke-width="1"/>

      <!-- Line item table -->
      <rect x="44" y="177" width="362" height="22" rx="5" fill="#f1f5f9"/>
      <text x="52" y="191.5" font-size="10" font-weight="700" fill="#475569">Description (HSN)</text>
      <text x="230" y="191.5" text-anchor="end" font-size="10" font-weight="700" fill="#475569">Qty</text>
      <text x="304" y="191.5" text-anchor="end" font-size="10" font-weight="700" fill="#475569">Rate</text>
      <text x="398" y="191.5" text-anchor="end" font-size="10" font-weight="700" fill="#475569">Amount</text>

      <text x="52" y="218" font-size="11.5" font-weight="600" fill="#0f172a">Copper Wire 2.5mm</text>
      <text x="52" y="232" font-size="9.5" fill="#64748b">HSN 8544 &#183; GST Slab 18%</text>
      <text x="230" y="220" text-anchor="end" font-family="{FONT_MONO}" font-size="11.5" fill="#0f172a">12</text>
      <text x="304" y="220" text-anchor="end" font-family="{FONT_MONO}" font-size="11.5" fill="#0f172a">&#8377;3,500</text>
      <text x="398" y="220" text-anchor="end" font-family="{FONT_MONO}" font-size="11.5" font-weight="700" fill="#0f172a">&#8377;42,000</text>

      <line x1="46" y1="244" x2="404" y2="244" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3 3"/>

      <!-- Tax breakdown -->
      <text x="52" y="263" font-size="11" fill="#475569">Taxable Subtotal</text>
      <text x="398" y="263" text-anchor="end" font-family="{FONT_MONO}" font-size="11.5" fill="#0f172a">&#8377;42,000</text>

      <text x="52" y="283" font-size="11" fill="#475569">CGST @ 9% (Intra-state)</text>
      <text x="398" y="283" text-anchor="end" font-family="{FONT_MONO}" font-size="11.5" fill="#0f172a">&#8377;3,780</text>

      <text x="52" y="303" font-size="11" fill="#475569">SGST @ 9% (Intra-state)</text>
      <text x="398" y="303" text-anchor="end" font-family="{FONT_MONO}" font-size="11.5" fill="#0f172a">&#8377;3,780</text>

      <!-- Grand total -->
      <rect x="44" y="315" width="362" height="36" rx="7" fill="#f8fafc" stroke="#cbd5e1"/>
      <text x="56" y="337.5" font-size="12.5" font-weight="700" fill="#0f172a">Grand Total</text>
      <text x="396" y="338.5" text-anchor="end" font-family="{FONT_MONO}" font-size="15.5" font-weight="700" fill="#0f172a">&#8377;49,560</text>

      <!-- Amount in words -->
      <text x="48" y="370" font-size="9.5" font-weight="600" fill="#64748b">AMOUNT IN WORDS</text>
      <text x="48" y="387" font-size="10.5" fill="#334155">Forty Nine Thousand Five Hundred Sixty Only</text>

      <!-- Hand-drawn red loop around invalid GSTIN (triggers at t=4.0s) -->
      <g opacity="0">
        {reveal_opacity(4.0, 0.15, fo_s, fo_e, dur)}
        <path d="M84 131 C85 119, 203 118, 205 131 C207 143, 86 144, 83 132 Z"
              fill="#dc2626" fill-opacity="0.08" stroke="#dc2626" stroke-width="2"
              stroke-linecap="round" stroke-dasharray="280" stroke-dashoffset="280">
          {anim("stroke-dashoffset", [280, 280, 0, 0, 280], [0.0, 4.0, 4.5, fo_s, dur], dur)}
        </path>
        <rect x="211" y="122" width="68" height="17" rx="8.5" fill="#dc2626"/>
        <text x="245" y="133.5" text-anchor="middle" font-size="9" font-weight="700" fill="#ffffff">Bad mod-36</text>
      </g>

      <!-- Hand-drawn red loop around duplicate Invoice # (triggers at t=4.7s) -->
      <g opacity="0">
        {reveal_opacity(4.7, 0.15, fo_s, fo_e, dur)}
        <path d="M103 153 C105 142, 208 141, 210 153 C211 164, 105 165, 103 154 Z"
              fill="#dc2626" fill-opacity="0.08" stroke="#dc2626" stroke-width="2"
              stroke-linecap="round" stroke-dasharray="250" stroke-dashoffset="250">
          {anim("stroke-dashoffset", [250, 250, 0, 0, 250], [0.0, 4.7, 5.2, fo_s, dur], dur)}
        </path>
        <rect x="215" y="144" width="60" height="17" rx="8.5" fill="#dc2626"/>
        <text x="245" y="155.5" text-anchor="middle" font-size="9" font-weight="700" fill="#ffffff">Duplicate</text>
      </g>

      <!-- Animated Gemini Vision scan beam (0.4s -> 2.0s) -->
      <g opacity="0">
        {window_opacity(0.35, 2.05, dur, ramp=0.15)}
        <g>
          {anim_transform("translate", ["0 0", "0 0", "0 340", "0 340"], [0.0, 0.4, 2.0, dur], dur)}
          <rect x="32" y="32" width="386" height="36" fill="url(#scanBeamGrad)"/>
          <line x1="32" y1="68" x2="418" y2="68" stroke="#2563eb" stroke-width="2"/>
        </g>
      </g>
    </g>"""

    # Right pane: Deterministic checks + HIGH RISK + Voice reply + Owner Gate
    checks_data = [
        (2.2, True, "Arithmetic (paise): \u20b942,000 + \u20b97,560 = \u20b949,560", "PASS"),
        (2.8, True, "GST split: 9% CGST + 9% SGST (intra-state)", "PASS"),
        (3.4, True, "Amount in words matches \u20b949,560", "PASS"),
        (4.0, False, "GSTIN mod-36 checksum invalid (got 3, exp W)", "FAIL"),
        (4.7, False, "Duplicate #INV-2026-0418 (paid 14 Dec)", "FAIL"),
    ]

    check_rows = []
    for idx, (t_start, ok, label, badge) in enumerate(checks_data):
        ry = 98 + idx * 27
        bg = "#f0fdf4" if ok else "#fef2f2"
        bd = "#bbf7d0" if ok else "#fecaca"
        fg = "#065f46" if ok else "#991b1b"
        pill_bg = "#059669" if ok else "#dc2626"
        glyph = "&#10003;" if ok else "&#10007;"
        check_rows.append(
            f"""
      <g opacity="0">
        {reveal_opacity(t_start, 0.22, fo_s, fo_e, dur)}
        <rect x="434" y="{ry}" width="414" height="24" rx="6" fill="{bg}" stroke="{bd}" stroke-width="1"/>
        <circle cx="448" cy="{ry + 12}" r="7" fill="{pill_bg}"/>
        <text x="448" y="{ry + 15.5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#ffffff">{glyph}</text>
        <text x="462" y="{ry + 15.5}" font-size="10.5" font-weight="600" fill="{fg}">{esc(label)}</text>
        <rect x="802" y="{ry + 4}" width="40" height="16" rx="8" fill="{pill_bg}"/>
        <text x="822" y="{ry + 15}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#ffffff">{badge}</text>
      </g>"""
        )

    eq_bars = equalizer_bars(
        x0=796,
        y_mid=259,
        count=5,
        bar_w=3.5,
        gap=3.5,
        max_h=14,
        color="#7c3aed",
        active_start=6.3,
        active_end=8.6,
        dur=dur,
    )

    right_pane = f"""
    <!-- Right Pane Header -->
    <g>
      <text x="436" y="83" font-size="12.5" font-weight="700" fill="#0f172a">Deterministic Code Engine</text>
      <rect x="616" y="69" width="84" height="19" rx="9.5" fill="#eff6ff" stroke="#bfdbfe"/>
      <text x="658" y="82" text-anchor="middle" font-size="9.5" font-weight="700" fill="#1d4ed8">Integer Paise</text>

      <!-- HIGH RISK badge pops in at t=5.5s -->
      <g opacity="0">
        {reveal_opacity(5.5, 0.22, fo_s, fo_e, dur)}
        <rect x="752" y="67" width="96" height="23" rx="11.5" fill="#dc2626"/>
        <text x="800" y="82" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ffffff" letter-spacing="0.4">HIGH RISK</text>
      </g>
    </g>

    <!-- Sequential deterministic check rows -->
    <g>
      {"".join(check_rows)}
    </g>

    <!-- Voice Reply Card (pops in at t=6.2s) -->
    <g opacity="0">
      {reveal_opacity(6.2, 0.25, fo_s, fo_e, dur)}
      <rect x="434" y="242" width="414" height="98" rx="10" fill="#f5f3ff" stroke="#ddd6fe" stroke-width="1"/>
      <circle cx="448" cy="259" r="4" fill="#7c3aed"/>
      <text x="458" y="262.5" font-size="10" font-weight="700" fill="#6d28d9">Gemini Live API &#183; Hindi / English Voice</text>
      {eq_bars}
      <line x1="444" y1="271" x2="838" y2="271" stroke="#e9d5ff" stroke-width="1"/>

      <rect x="444" y="278" width="44" height="16" rx="4" fill="#ffffff" stroke="#ddd6fe"/>
      <text x="466" y="289.5" text-anchor="middle" font-size="9" font-weight="700" fill="#475569">Owner</text>
      <text x="496" y="289.5" font-size="11" font-weight="700" fill="#0f172a">&quot;Ye bill pay karun?&quot;</text>

      <rect x="444" y="301" width="44" height="16" rx="4" fill="#7c3aed"/>
      <text x="466" y="312.5" text-anchor="middle" font-size="9" font-weight="700" fill="#ffffff">Munim</text>
      <text x="496" y="312" font-size="10.8" font-weight="500" fill="#1e1b4b">&quot;Mat pay kijiye &#8212; GSTIN galat hai aur</text>
      <text x="496" y="328" font-size="10.8" font-weight="500" fill="#1e1b4b">bill #0418 pehle pay ho chuka hai.&quot;</text>
    </g>

    <!-- Owner Approval Gate (bottom right) -->
    <g filter="url(#cardShadow)">
      <rect x="434" y="350" width="414" height="56" rx="10" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <g>
      <!-- Pre-click gate label -->
      <g>
        {anim("opacity", [1, 1, 0, 0, 1], [0.0, 8.85, 9.0, 11.4, dur], dur)}
        <text x="448" y="373" font-size="11" font-weight="700" fill="#0f172a">Owner Approval Gate</text>
        <text x="448" y="389" font-size="10" fill="#64748b">Nothing paid without yes</text>
      </g>

      <!-- Post-click Firestore confirmation pill -->
      <g opacity="0">
        {reveal_opacity(8.95, 0.2, fo_s, fo_e, dur)}
        <rect x="442" y="364" width="186" height="28" rx="14" fill="#0f172a"/>
        <circle cx="456" cy="378" r="4" fill="#ffca28"/>
        <text x="466" y="381.5" font-size="9.5" font-weight="600" fill="#ffffff">Rejected &#183; Saved to Firestore</text>
      </g>

      <!-- Approve button (dims after Reject is clicked) -->
      <g>
        {anim("opacity", [1, 1, 0.35, 0.35, 1], [0.0, 8.85, 9.05, fo_s, dur], dur)}
        <rect x="636" y="363" width="94" height="30" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
        <text x="683" y="382" text-anchor="middle" font-size="11.5" font-weight="600" fill="#334155">Approve</text>
      </g>

      <!-- Reject button (outline state before click) -->
      <g>
        <rect x="740" y="363" width="96" height="30" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="1.4"/>
        <text x="788" y="382" text-anchor="middle" font-size="11.5" font-weight="700" fill="#dc2626">Reject</text>
      </g>

      <!-- Reject button (filled solid crimson after click at 8.95s) -->
      <g opacity="0">
        {reveal_opacity(8.92, 0.14, fo_s, fo_e, dur)}
        <rect x="740" y="363" width="96" height="30" rx="8" fill="#dc2626"/>
        <text x="788" y="382" text-anchor="middle" font-size="11.5" font-weight="700" fill="#ffffff">&#10003; Rejected</text>
      </g>

      <!-- Tap ripple on Reject button at t=8.8s -->
      <circle cx="788" cy="378" r="6" fill="none" stroke="#dc2626" stroke-width="2.5" opacity="0">
        {anim("r", [5, 5, 24, 30, 5], [0.0, 8.75, 9.05, 9.25, dur], dur)}
        {anim("opacity", [0, 0, 0.85, 0, 0], [0.0, 8.74, 8.82, 9.25, dur], dur)}
      </circle>
    </g>"""

    return shell_frame(
        title="Munim end-to-end bill verification demo",
        desc=(
            "Looping illustration of Munim scanning an Indian GST invoice, running "
            "deterministic integer-paise checks, flagging an invalid GSTIN checksum "
            "and duplicate invoice, explaining the verdict in Hindi voice, and "
            "recording the owner's Reject decision in Firestore."
        ),
        defs_extra=defs_extra,
        topbar_inner=topbar,
        body_inner=invoice_pane + right_pane,
        footer_text="Code checks every rupee and checksum in integer paise. Gemini explains; the owner decides.",
        clip_id="heroViewport",
    )


# ---------------------------------------------------------------------------
# SVG 2: checks.svg (dur="11s")
# ---------------------------------------------------------------------------
def build_checks() -> str:
    dur = 11.0
    fo_s, fo_e = 10.1, 10.7

    defs_extra = """
    <linearGradient id="riskGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="48%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#dc2626"/>
    </linearGradient>
    <clipPath id="riskBarClip">
      <rect x="46" y="372" width="788" height="14" rx="7"/>
    </clipPath>"""

    topbar = f"""{brand_mark(32, 26)}
    <text x="120" y="41.5" font-size="12.5" font-weight="600" fill="#475569">Deterministic Verification Engine</text>
    <rect x="612" y="26" width="236" height="22" rx="11" fill="#eff6ff" stroke="#bfdbfe"/>
    <text x="730" y="40.5" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1d4ed8">Invariant: The LLM never computes money</text>"""

    # Left card: Gemini Vision -> JSON
    left_box = f"""
    <!-- Left Box: Gemini Vision -> JSON -->
    <g filter="url(#cardShadow)">
      <rect x="32" y="68" width="238" height="256" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <path d="M32 80 Q32 68 44 68 L258 68 Q270 68 270 80 L270 102 L32 102 Z" fill="#eff6ff"/>
    <line x1="32" y1="102" x2="270" y2="102" stroke="#dbeafe" stroke-width="1"/>
    <!-- Gemini sparkle icon -->
    <path d="M48 79 L50.5 84.5 L56 87 L50.5 89.5 L48 95 L45.5 89.5 L40 87 L45.5 84.5 Z" fill="#2563eb"/>
    <text x="64" y="90" font-size="12" font-weight="700" fill="#1e3a8a">Gemini Vision &#8594; JSON</text>

    <text x="44" y="119" font-size="10" font-weight="600" fill="#64748b">Strict Structured Schema Output</text>

    <!-- JSON payload box -->
    <rect x="44" y="128" width="214" height="154" rx="8" fill="#0f172a"/>
    <g font-family="{FONT_MONO}" font-size="10">
      <text x="54" y="147" fill="#94a3b8">{{</text>
      <text x="64" y="164" fill="#cbd5e1">&quot;supplier&quot;: &quot;Shree Balaji&quot;,</text>
      <text x="64" y="181" fill="#fca5a5">&quot;gstin&quot;: &quot;07AABCS1429B1Z3&quot;,</text>
      <text x="64" y="198" fill="#fca5a5">&quot;inv_no&quot;: &quot;INV-2026-0418&quot;,</text>
      <text x="64" y="215" fill="#93c5fd">&quot;qty&quot;: 12, &quot;rate&quot;: 3500,</text>
      <text x="64" y="232" fill="#93c5fd">&quot;cgst&quot;: 3780, &quot;sgst&quot;: 3780,</text>
      <text x="64" y="249" fill="#6ee7b7">&quot;total&quot;: 49560</text>
      <text x="54" y="266" fill="#94a3b8">}}</text>
    </g>

    <!-- Highlight pulse over JSON block at start -->
    <rect x="44" y="128" width="214" height="154" rx="8" fill="none" stroke="#3b82f6" stroke-width="2" opacity="0">
      {window_opacity(0.25, 1.5, dur, ramp=0.25, peak=0.9)}
    </rect>

    <rect x="44" y="291" width="214" height="23" rx="6" fill="#f8fafc" stroke="#e2e8f0"/>
    <text x="151" y="306" text-anchor="middle" font-size="10" font-weight="600" fill="#475569">Role: Extract raw fields only</text>"""

    # Middle flow bridge: -> paise: 4956000 (Zero LLM math)
    mid_bridge = f"""
    <!-- Middle Flow Bridge -->
    <line x1="270" y1="196" x2="416" y2="196" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="5 4"/>
    <polygon points="414,191 422,196 414,201" fill="#2563eb"/>

    <!-- Animated packet dots crossing the boundary -->
    <circle cx="274" cy="196" r="4.5" fill="#2563eb" opacity="0">
      {anim("cx", [274, 274, 412, 412], [0.0, 1.0, 2.3, dur], dur)}
      {window_opacity(0.95, 2.35, dur, ramp=0.15)}
    </circle>
    <circle cx="274" cy="196" r="3.5" fill="#4f46e5" opacity="0">
      {anim("cx", [274, 274, 412, 412], [0.0, 1.45, 2.75, dur], dur)}
      {window_opacity(1.4, 2.8, dur, ramp=0.15)}
    </circle>

    <!-- Boundary conversion card -->
    <g filter="url(#cardShadow)">
      <rect x="284" y="150" width="122" height="92" rx="11" fill="#ffffff" stroke="#2563eb" stroke-width="1.6"/>
    </g>
    <text x="345" y="168" text-anchor="middle" font-size="9" font-weight="700" fill="#2563eb" letter-spacing="0.5">INTEGER BOUNDARY</text>
    <text x="345" y="187" text-anchor="middle" font-family="{FONT_MONO}" font-size="10.5" fill="#475569">&#8594; paise:</text>
    <text x="345" y="207" text-anchor="middle" font-family="{FONT_MONO}" font-size="14" font-weight="700" fill="#0f172a">4956000</text>
    <rect x="298" y="217" width="94" height="17" rx="8.5" fill="#dcfce7"/>
    <text x="345" y="228.5" text-anchor="middle" font-size="9.5" font-weight="700" fill="#166534">Zero LLM math</text>"""

    # Right panel: all 6 checks
    six_checks = [
        (2.2, False, "1. GSTIN mod-36 checksum", "FAIL (HIGH)"),
        (2.85, True, "2. Line-item & total arithmetic (paise)", "PASS"),
        (3.5, True, "3. GST slab & CGST/SGST vs IGST", "PASS"),
        (4.15, False, "4. Firestore duplicate lookup", "FAIL (HIGH)"),
        (4.8, True, "5. Indian lakh/crore words match", "PASS"),
        (5.45, True, "6. Supplier history anomaly", "PASS"),
    ]

    check_items = []
    for idx, (t_on, ok, label, pill_text) in enumerate(six_checks):
        ry = 109 + idx * 34
        bg = "#f0fdf4" if ok else "#fef2f2"
        bd = "#86efac" if ok else "#fca5a5"
        fg = "#065f46" if ok else "#991b1b"
        pill_bg = "#059669" if ok else "#dc2626"
        pill_w = 50 if ok else 82
        pill_x = 834 - pill_w
        glyph = "&#10003;" if ok else "&#10007;"

        check_items.append(
            f"""
      <!-- Base pending state -->
      <rect x="434" y="{ry}" width="402" height="29" rx="7" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/>
      <text x="448" y="{ry + 18.5}" font-size="11" font-weight="500" fill="#64748b">{esc(label)}</text>
      <rect x="780" y="{ry + 6}" width="48" height="17" rx="8.5" fill="#e2e8f0"/>
      <text x="804" y="{ry + 17.5}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#64748b">WAIT</text>

      <!-- Illuminated verified state -->
      <g opacity="0">
        {reveal_opacity(t_on, 0.22, fo_s, fo_e, dur)}
        <rect x="434" y="{ry}" width="402" height="29" rx="7" fill="{bg}" stroke="{bd}" stroke-width="1.2"/>
        <circle cx="448" cy="{ry + 14.5}" r="7" fill="{pill_bg}"/>
        <text x="448" y="{ry + 18}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#ffffff">{glyph}</text>
        <text x="462" y="{ry + 18.5}" font-size="11" font-weight="600" fill="{fg}">{esc(label)}</text>
        <rect x="{pill_x}" y="{ry + 5.5}" width="{pill_w}" height="18" rx="9" fill="{pill_bg}"/>
        <text x="{pill_x + pill_w / 2:.1f}" y="{ry + 17.5}" text-anchor="middle" font-size="9" font-weight="700" fill="#ffffff">{esc(pill_text)}</text>
      </g>"""
        )

    right_panel = f"""
    <!-- Right Panel: 6 Deterministic Checks -->
    <g filter="url(#cardShadow)">
      <rect x="422" y="68" width="426" height="256" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <path d="M422 80 Q422 68 434 68 L836 68 Q848 68 848 80 L848 102 L422 102 Z" fill="#f8fafc"/>
    <line x1="422" y1="102" x2="848" y2="102" stroke="#e2e8f0" stroke-width="1"/>
    <text x="436" y="89.5" font-size="12" font-weight="700" fill="#0f172a">Pure Backend Code &#183; 6 Checks</text>
    <text x="836" y="89" text-anchor="end" font-family="{FONT_MONO}" font-size="9.5" fill="#64748b">{{check, pass, severity}}</text>
    {"".join(check_items)}"""

    # Bottom risk weight bar
    risk_bar = f"""
    <!-- Bottom Deterministic Risk Weight Bar -->
    <g filter="url(#cardShadow)">
      <rect x="32" y="336" width="816" height="70" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <text x="46" y="358" font-size="12" font-weight="700" fill="#0f172a">Deterministic Risk Weights</text>
    <text x="224" y="358" font-size="10.5" fill="#64748b">(reproducible scoring from check severities &#8212; never model discretion)</text>

    <!-- Verdict badge pops in at t=6.2s -->
    <g opacity="0">
      {reveal_opacity(6.2, 0.25, fo_s, fo_e, dur)}
      <rect x="684" y="343" width="150" height="23" rx="11.5" fill="#dc2626"/>
      <text x="759" y="358" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ffffff" letter-spacing="0.4">VERDICT: HIGH RISK</text>
    </g>

    <!-- Progress track -->
    <rect x="46" y="372" width="788" height="14" rx="7" fill="#f1f5f9" stroke="#e2e8f0"/>
    <g clip-path="url(#riskBarClip)">
      <rect x="46" y="372" width="0" height="14" fill="url(#riskGrad)">
        {anim("width", [0, 0, 380, 405, 728, 728, 0, 0], [0.0, 2.2, 2.7, 4.1, 4.75, fo_s, fo_e, dur], dur)}
      </rect>
    </g>
    <!-- Tier dividers -->
    <line x1="308" y1="371" x2="308" y2="387" stroke="#ffffff" stroke-width="2"/>
    <line x1="571" y1="371" x2="571" y2="387" stroke="#ffffff" stroke-width="2"/>

    <text x="177" y="400" text-anchor="middle" font-size="9.5" font-weight="700" fill="#059669">LOW (All checks pass)</text>
    <text x="440" y="400" text-anchor="middle" font-size="9.5" font-weight="700" fill="#d97706">MEDIUM (Caution / outlier)</text>
    <text x="702" y="400" text-anchor="middle" font-size="9.5" font-weight="700" fill="#dc2626">HIGH (Hard fraud / compliance red flag)</text>"""

    return shell_frame(
        title="Munim deterministic verification pipeline",
        desc=(
            "Visualizing Munim's core invariant that the LLM never computes money: "
            "Gemini Vision extracts structured JSON, the backend casts currency to "
            "integer paise, runs 6 independent code checks, and computes a deterministic "
            "HIGH RISK verdict."
        ),
        defs_extra=defs_extra,
        topbar_inner=topbar,
        body_inner=left_box + mid_bridge + right_panel + risk_bar,
        footer_text="All currency is cast to integer paise at the boundary. Every check is unit-testable, auditable, and 100% deterministic.",
        clip_id="checksViewport",
    )


# ---------------------------------------------------------------------------
# SVG 3: voice-approve.svg (dur="11s")
# ---------------------------------------------------------------------------
def build_voice_approve() -> str:
    dur = 11.0
    fo_s, fo_e = 10.1, 10.7

    defs_extra = """
    <linearGradient id="micGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#7c3aed"/>
      <stop offset="100%" stop-color="#4f46e5"/>
    </linearGradient>"""

    topbar = f"""{brand_mark(32, 26)}
    <text x="120" y="41.5" font-size="12.5" font-weight="600" fill="#475569">Gemini Live API &#183; Voice &amp; Owner Gate</text>
    <rect x="634" y="26" width="214" height="22" rx="11" fill="#f5f3ff" stroke="#ddd6fe"/>
    <text x="741" y="40.5" text-anchor="middle" font-size="10.5" font-weight="700" fill="#6d28d9">Grounded Voice &#183; Human-in-the-Loop</text>"""

    # Left panel: Mobile phone voice card
    phone_wave = equalizer_bars(
        x0=76,
        y_mid=252,
        count=13,
        bar_w=5.5,
        gap=6.5,
        max_h=38,
        color="#7c3aed",
        active_start=0.5,
        active_end=2.4,
        dur=dur,
    )

    left_phone = f"""
    <!-- Left Panel: Mobile Phone Voice Card -->
    <g filter="url(#cardShadow)">
      <rect x="36" y="68" width="228" height="336" rx="24" fill="#0f172a" stroke="#334155" stroke-width="1.4"/>
    </g>
    <rect x="44" y="76" width="212" height="320" rx="18" fill="#ffffff"/>
    <!-- Speaker notch -->
    <rect x="122" y="83" width="56" height="4.5" rx="2.25" fill="#e2e8f0"/>

    <!-- Phone app header -->
    <text x="58" y="106" font-size="11" font-weight="700" fill="#0f172a">&#8377; Munim Voice</text>
    <circle cx="212" cy="102" r="3.5" fill="#10b981"/>
    <text x="220" y="105.5" font-size="9" font-weight="700" fill="#059669">LIVE</text>

    <!-- Active bill context strip -->
    <rect x="56" y="116" width="188" height="34" rx="8" fill="#f8fafc" stroke="#e2e8f0"/>
    <text x="65" y="130" font-size="10" font-weight="700" fill="#0f172a">Shree Balaji Traders</text>
    <text x="65" y="143" font-family="{FONT_MONO}" font-size="9.5" fill="#64748b">#INV-2026-0418 &#183; &#8377;49,560</text>

    <!-- Owner speech bubble -->
    <g opacity="0">
      {reveal_opacity(0.45, 0.25, fo_s, fo_e, dur)}
      <rect x="60" y="160" width="184" height="58" rx="12" fill="#eff6ff" stroke="#bfdbfe"/>
      <text x="72" y="176" font-size="8.5" font-weight="700" fill="#1d4ed8" letter-spacing="0.4">OWNER &#183; HINDI VOICE</text>
      <text x="72" y="193" font-size="11.5" font-weight="700" fill="#0f172a">&quot;Kya galat hai is</text>
      <text x="72" y="209" font-size="11.5" font-weight="700" fill="#0f172a">bill mein?&quot;</text>
    </g>

    <!-- Animated audio waveform bars -->
    <g>
      {phone_wave}
    </g>

    <!-- Pulsing Mic button -->
    <g>
      <circle cx="150" cy="326" r="24" fill="none" stroke="#7c3aed" stroke-width="2" opacity="0">
        {anim("r", [24, 40, 42, 24], [0.0, 1.4, 2.5, dur], dur)}
        {anim("opacity", [0.55, 0, 0, 0.55], [0.0, 1.4, 2.5, dur], dur)}
      </circle>
      <circle cx="150" cy="326" r="24" fill="none" stroke="#7c3aed" stroke-width="1.5" opacity="0">
        {anim("r", [24, 24, 40, 42, 24], [0.0, 0.7, 2.1, 2.8, dur], dur)}
        {anim("opacity", [0, 0.45, 0, 0, 0], [0.0, 0.7, 2.1, 2.8, dur], dur)}
      </circle>
      <circle cx="150" cy="326" r="24" fill="url(#micGrad)"/>
      <rect x="145" y="314" width="10" height="16" rx="5" fill="#ffffff"/>
      <path d="M140.5 325.5 A9.5 9.5 0 0 0 159.5 325.5" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
      <line x1="150" y1="335" x2="150" y2="340" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    </g>
    <text x="150" y="376" text-anchor="middle" font-size="9.5" font-weight="600" fill="#64748b">Hindi / English &#183; Gemini Live</text>"""

    # Middle flow: Live API tool call -> verified backend JSON
    middle_flow = f"""
    <!-- Connector from phone to Step 1 -->
    <line x1="264" y1="118" x2="284" y2="118" stroke="#c4b5fd" stroke-width="2"/>
    <polygon points="281,113.5 289,118 281,122.5" fill="#7c3aed"/>

    <!-- Step 1: Function Calling pill card -->
    <g filter="url(#cardShadow)">
      <rect x="289" y="74" width="252" height="84" rx="11" fill="#ffffff" stroke="#e2e8f0" stroke-width="1"/>
    </g>
    <g opacity="0">
      {reveal_opacity(1.8, 0.25, fo_s, fo_e, dur)}
      <rect x="289" y="74" width="252" height="84" rx="11" fill="#f5f3ff" stroke="#c4b5fd" stroke-width="1.4"/>
    </g>
    <text x="302" y="94" font-size="9.5" font-weight="700" fill="#6d28d9" letter-spacing="0.4">1. LIVE API FUNCTION CALL</text>
    <rect x="300" y="103" width="230" height="43" rx="7" fill="#ffffff" stroke="#ddd6fe"/>
    <text x="309" y="119" font-size="9.5" font-weight="700" fill="#7c3aed">Live API &#8594; Backend Tool</text>
    <text x="309" y="137" font-family="{FONT_MONO}" font-size="10.2" font-weight="700" fill="#0f172a">get_invoice_verdict(&quot;INV-0418&quot;)</text>

    <!-- Downward arrow from Step 1 to Step 2 -->
    <line x1="415" y1="158" x2="415" y2="196" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="4 3"/>
    <polygon points="410.5,193 415,201 419.5,193" fill="#2563eb"/>
    <circle cx="415" cy="162" r="4" fill="#7c3aed" opacity="0">
      {anim("cy", [162, 162, 194, 194], [0.0, 2.3, 3.2, dur], dur)}
      {window_opacity(2.25, 3.25, dur, ramp=0.15)}
    </circle>
    <text x="426" y="182" font-size="9.5" font-weight="600" fill="#64748b">Fetches code verdict</text>

    <!-- Step 2: Verified Backend JSON -->
    <g filter="url(#cardShadow)">
      <rect x="289" y="201" width="252" height="136" rx="11" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <g opacity="0">
      {reveal_opacity(3.2, 0.25, fo_s, fo_e, dur)}
      <rect x="289" y="201" width="252" height="136" rx="11" fill="#ffffff" stroke="#2563eb" stroke-width="1.6"/>
    </g>
    <text x="302" y="220" font-size="9.5" font-weight="700" fill="#1d4ed8" letter-spacing="0.4">2. VERIFIED BACKEND JSON</text>
    <rect x="300" y="228" width="230" height="78" rx="7" fill="#0f172a"/>
    <g font-family="{FONT_MONO}" font-size="10">
      <text x="310" y="244" fill="#94a3b8">{{</text>
      <text x="322" y="259" fill="#fca5a5">&quot;verdict&quot;: &quot;HIGH&quot;,</text>
      <text x="322" y="274" fill="#fde68a">&quot;flags&quot;: [&quot;bad_gstin&quot;,</text>
      <text x="380" y="289" fill="#fde68a">&quot;duplicate&quot;]</text>
      <text x="310" y="301" fill="#94a3b8">}}</text>
    </g>
    <rect x="300" y="312" width="230" height="18" rx="5" fill="#ecfdf5"/>
    <text x="415" y="324" text-anchor="middle" font-size="9.2" font-weight="700" fill="#065f46">Code-verified &#183; Never invented by LLM</text>

    <!-- Bottom grounding guarantee pill -->
    <rect x="289" y="349" width="252" height="53" rx="10" fill="#f8fafc" stroke="#e2e8f0"/>
    <text x="302" y="369" font-size="9.5" font-weight="700" fill="#475569" letter-spacing="0.3">3. GROUNDED EXPLANATION</text>
    <text x="302" y="387" font-size="10.2" fill="#334155">Gemini only narrates returned JSON facts.</text>

    <!-- Connector from Step 2 to Right Spoken Reply -->
    <path d="M541 260 L552 260 L552 148 L562 148" fill="none" stroke="#c4b5fd" stroke-width="2"/>
    <polygon points="559,143.5 567,148 559,152.5" fill="#7c3aed"/>
    <circle cx="552" cy="260" r="4" fill="#2563eb" opacity="0">
      {anim("cy", [260, 260, 148, 148], [0.0, 4.1, 4.7, dur], dur)}
      {window_opacity(4.05, 4.75, dur, ramp=0.12)}
    </circle>"""

    # Right panel: Munim spoken reply + Owner Decision Gate
    reply_eq = equalizer_bars(
        x0=806,
        y_mid=84,
        count=5,
        bar_w=3.2,
        gap=3.2,
        max_h=13,
        color="#7c3aed",
        active_start=4.8,
        active_end=7.1,
        dur=dur,
    )

    right_panel = f"""
    <!-- Right Top Card: Munim Spoken Reply -->
    <g filter="url(#cardShadow)">
      <rect x="567" y="68" width="281" height="164" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <g opacity="0">
      {reveal_opacity(4.75, 0.25, fo_s, fo_e, dur)}
      <rect x="567" y="68" width="281" height="164" rx="12" fill="#ffffff" stroke="#c4b5fd" stroke-width="1.5"/>
      <path d="M567 80 Q567 68 579 68 L836 68 Q848 68 848 80 L848 100 L567 100 Z" fill="#f5f3ff"/>
      <line x1="567" y1="100" x2="848" y2="100" stroke="#e9d5ff" stroke-width="1"/>
      <circle cx="581" cy="84" r="4" fill="#7c3aed"/>
      <text x="591" y="88" font-size="11" font-weight="700" fill="#6d28d9">Munim &#183; Spoken Reply</text>
      {reply_eq}

      <!-- Verified flag citations -->
      <rect x="579" y="108" width="118" height="19" rx="9.5" fill="#fef2f2" stroke="#fecaca"/>
      <text x="638" y="120.5" text-anchor="middle" font-size="9.2" font-weight="700" fill="#991b1b">&#10007; bad_gstin</text>

      <rect x="704" y="108" width="132" height="19" rx="9.5" fill="#fef2f2" stroke="#fecaca"/>
      <text x="770" y="120.5" text-anchor="middle" font-size="9.2" font-weight="700" fill="#991b1b">&#10007; duplicate #0418</text>

      <!-- Transcript -->
      <text x="580" y="147" font-size="11" fill="#1e1b4b">&quot;Is bill mein do red flags hain:</text>
      <text x="580" y="164" font-size="11" fill="#1e1b4b">GSTIN checksum galat hai aur</text>
      <text x="580" y="181" font-size="11" fill="#1e1b4b">#0418 pehle pay ho chuka hai.</text>
      <text x="580" y="199" font-size="11" font-weight="700" fill="#991b1b">Abhi payment mat kijiye.&quot;</text>
      <text x="580" y="220" font-size="9.5" fill="#64748b">Grounded in verified backend flags</text>
    </g>

    <!-- Right Bottom Card: Explicit Owner Decision Gate -->
    <g filter="url(#cardShadow)">
      <rect x="567" y="244" width="281" height="160" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/>
    </g>
    <text x="581" y="266" font-size="12" font-weight="700" fill="#0f172a">Owner Decision Gate</text>
    <text x="581" y="282" font-size="10" fill="#64748b">Nothing paid without yes &#183; Explicit tap</text>

    <!-- Approve button -->
    <g>
      {anim("opacity", [1, 1, 0.35, 0.35, 1], [0.0, 7.6, 7.8, fo_s, dur], dur)}
      <rect x="581" y="294" width="120" height="36" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="1.2"/>
      <text x="641" y="316" text-anchor="middle" font-size="12" font-weight="600" fill="#334155">Approve</text>
    </g>

    <!-- Reject button (outline before tap) -->
    <g>
      <rect x="713" y="294" width="120" height="36" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="1.4"/>
      <text x="773" y="316" text-anchor="middle" font-size="12" font-weight="700" fill="#dc2626">Reject</text>
    </g>

    <!-- Reject button (filled solid after tap at t=7.7s) -->
    <g opacity="0">
      {reveal_opacity(7.68, 0.14, fo_s, fo_e, dur)}
      <rect x="713" y="294" width="120" height="36" rx="8" fill="#dc2626"/>
      <text x="773" y="316" text-anchor="middle" font-size="12" font-weight="700" fill="#ffffff">&#10003; Rejected</text>
    </g>

    <!-- Click ripple on Reject button at t=7.55s -->
    <circle cx="773" cy="312" r="6" fill="none" stroke="#dc2626" stroke-width="2.5" opacity="0">
      {anim("r", [5, 5, 25, 32, 5], [0.0, 7.52, 7.82, 8.05, dur], dur)}
      {anim("opacity", [0, 0, 0.85, 0, 0], [0.0, 7.5, 7.58, 8.05, dur], dur)}
    </circle>

    <!-- Firestore timestamped audit pill (pops in at t=8.0s) -->
    <g opacity="0">
      {reveal_opacity(7.95, 0.22, fo_s, fo_e, dur)}
      <rect x="581" y="344" width="252" height="46" rx="9" fill="#0f172a"/>
      <circle cx="597" cy="367" r="5" fill="#ffca28"/>
      <text x="610" y="363" font-family="{FONT_MONO}" font-size="10.2" font-weight="700" fill="#ffffff">Firestore &#183; REJECTED &#183; 12:04 IST</text>
      <text x="610" y="379" font-size="9.5" fill="#94a3b8">Timestamped audit + full 6-check snapshot</text>
    </g>"""

    return shell_frame(
        title="Munim Gemini Live API voice and owner approval gate",
        desc=(
            "Looping illustration of Munim's Hindi/English Gemini Live API voice "
            "workflow using function calling to fetch code-verified verdicts before "
            "speaking, followed by the owner tapping Reject and saving a timestamped "
            "audit record to Cloud Firestore."
        ),
        defs_extra=defs_extra,
        topbar_inner=topbar,
        body_inner=left_phone + middle_flow + right_panel,
        footer_text="Gemini Live API calls backend tools for verified facts. No rupee moves without an explicit owner decision.",
        clip_id="voiceViewport",
    )


def main() -> None:
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    outputs = {
        "hero-check.svg": build_hero_check(),
        "checks.svg": build_checks(),
        "voice-approve.svg": build_voice_approve(),
    }
    for filename, svg in outputs.items():
        path = MEDIA_DIR / filename
        path.write_text(svg, encoding="utf-8")
        print(f"Wrote {path} ({len(svg):,} bytes)")


if __name__ == "__main__":
    main()
