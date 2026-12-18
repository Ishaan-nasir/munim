#!/usr/bin/env python3
"""Generate looping SMIL-animated editorial SVGs for Munim's README.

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
FONT_MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"

# Editorial Indian Ledger Palette (restrained paper, carbon ink, indigo, vermilion stamp)
PAPER = "#FAFAF7"
SHEET = "#FFFFFF"
WASH = "#F3F1EA"
RULE = "#E5E2DA"
RULE_SOFT = "#ECE9E2"
RULE_STRONG = "#D5D1C6"
INK = "#141413"
INK_MID = "#4A4741"
INK_MUTED = "#7A766D"
INK_FAINT = "#B2AEA4"
INDIGO = "#1D4ED8"
VERMILION = "#C2352B"
VERMILION_TINT = "#FDF2F1"
MOSS = "#1F6F50"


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
    t_pre = max(0.01, round(start - 0.02, 3))
    t_in = round(start + fade_in, 3)
    if t_in >= fade_out_start:
        raise ValueError("fade_in overlaps fade_out_start")
    return anim(
        "opacity",
        [0, 0, peak, peak, 0, 0],
        [0.0, t_pre, t_in, fade_out_start, fade_out_end, dur],
        dur,
    )


def hide_on_reveal(
    start: float,
    fade_out: float,
    restore_start: float,
    restore_end: float,
    dur: float,
    base: float = 1.0,
) -> str:
    """Visible from t=0, fades out at `start`, restores cleanly at loop end."""
    t_pre = max(0.01, round(start - 0.02, 3))
    t_out = round(start + fade_out, 3)
    return anim(
        "opacity",
        [base, base, 0, 0, base, base],
        [0.0, t_pre, t_out, restore_start, restore_end, dur],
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
            [0.0, round(end - ramp, 3), end, dur],
            dur,
        )
    return anim(
        "opacity",
        [0, 0, peak, peak, 0, 0],
        [0.0, start, round(start + ramp, 3), round(end - ramp, 3), end, dur],
        dur,
    )


def audio_bars(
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
    idle_color: str = RULE_STRONG,
) -> str:
    """Refined minimal audio bars active during [active_start, active_end]."""
    out = []
    patterns = [
        [0.24, 0.78, 0.36, 0.96, 0.42, 0.74, 0.24],
        [0.32, 0.56, 0.94, 0.40, 0.88, 0.46, 0.26],
        [0.26, 0.92, 0.48, 0.80, 0.34, 0.90, 0.26],
        [0.36, 0.44, 0.86, 0.52, 0.96, 0.40, 0.24],
        [0.24, 0.72, 0.34, 0.84, 0.48, 0.68, 0.24],
    ]
    idle_h = round(max_h * 0.22, 1)
    idle_y = round(y_mid - idle_h / 2.0, 1)

    for i in range(count):
        pat = patterns[i % len(patterns)]
        bx = x0 + i * (bar_w + gap)
        step = (active_end - active_start) / (len(pat) - 1)
        h_vals: list[str | int | float] = [idle_h]
        y_vals: list[str | int | float] = [idle_y]
        times: list[float] = [0.0]

        if active_start > 0.08:
            h_vals.append(idle_h)
            y_vals.append(idle_y)
            times.append(round(active_start - 0.06, 3))

        for j, frac in enumerate(pat):
            hh = round(max_h * frac, 1)
            yy = round(y_mid - hh / 2.0, 1)
            h_vals.append(hh)
            y_vals.append(yy)
            times.append(round(active_start + j * step, 3))

        if active_end < dur - 0.08:
            h_vals.append(idle_h)
            y_vals.append(idle_y)
            times.append(round(active_end + 0.06, 3))

        h_vals.append(idle_h)
        y_vals.append(idle_y)
        times.append(dur)

        fill_anim = anim(
            "fill",
            [idle_color, idle_color, color, color, idle_color, idle_color],
            [
                0.0,
                max(0.02, round(active_start - 0.06, 3)),
                round(active_start + 0.08, 3),
                round(active_end - 0.08, 3),
                min(dur - 0.02, round(active_end + 0.08, 3)),
                dur,
            ],
            dur,
        )

        out.append(
            f'<rect x="{bx:.1f}" y="{idle_y:.1f}" width="{bar_w:.1f}" height="{idle_h:.1f}" '
            f'rx="{bar_w / 2:.1f}" fill="{idle_color}">'
            f'{anim("height", h_vals, times, dur)}'
            f'{anim("y", y_vals, times, dur)}'
            f"{fill_anim}"
            f"</rect>"
        )
    return "\n    ".join(out)


def studio_sheet(
    title: str,
    desc: str,
    defs_extra: str,
    header_right: str,
    header_subtitle: str,
    body_inner: str,
) -> str:
    """Wrap scene in a crisp, razor-sharp archival paper studio card."""
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="{esc(title)}">
  <title>{esc(title)}</title>
  <desc>{esc(desc)}</desc>
  <defs>
    <filter id="paperShadow" x="-3%" y="-3%" width="106%" height="110%">
      <feDropShadow dx="0" dy="1" stdDeviation="2" flood-color="#141413" flood-opacity="0.04"/>
    </filter>
    {defs_extra}
  </defs>

  <!-- Crisp studio sheet -->
  <rect x="1" y="1" width="{W - 2}" height="{H - 2}" rx="12" fill="{PAPER}" stroke="#DFDCD3" stroke-width="1"/>

  <g font-family="{FONT_SANS}">
    <!-- Quiet editorial header -->
    <text x="36" y="34" font-size="16" font-weight="700" fill="{INK}" letter-spacing="-0.2">&#8377; Munim</text>
    <text x="116" y="34" font-size="13.5" fill="{INK_MUTED}">{esc(header_subtitle)}</text>
    {header_right}
    <line x1="36" y1="52" x2="844" y2="52" stroke="{RULE}" stroke-width="1"/>

    <!-- Scene content -->
    {body_inner}
  </g>
</svg>
"""


# ---------------------------------------------------------------------------
# SVG 1: hero-check.svg (880x460, dur="11s")
# ---------------------------------------------------------------------------
def build_hero_check() -> str:
    dur = 11.0
    fo_s, fo_e = 10.1, 10.7

    defs_extra = """
    <clipPath id="invoiceSheetClip">
      <rect x="36" y="70" width="378" height="356" rx="6"/>
    </clipPath>
    <linearGradient id="scanWash" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1D4ED8" stop-opacity="0"/>
      <stop offset="100%" stop-color="#1D4ED8" stop-opacity="0.11"/>
    </linearGradient>"""

    header_right = f"""
    <!-- Live phase status (typographic, dot on right edge so variable font widths never collide) -->
    <g font-size="13" font-weight="500">
      <g>
        {window_opacity(0.0, 2.0, dur, ramp=0.18)}
        <text x="830" y="34" text-anchor="end" fill="{INK_MID}">Reading bill fields...</text>
        <circle cx="840.5" cy="29.5" r="3.5" fill="{INDIGO}"/>
      </g>
      <g opacity="0">
        {window_opacity(1.9, 4.8, dur, ramp=0.18)}
        <text x="830" y="34" text-anchor="end" fill="{INK_MID}">Checking in integer paise...</text>
        <circle cx="840.5" cy="29.5" r="3.5" fill="{INDIGO}"/>
      </g>
      <g opacity="0">
        {window_opacity(4.7, 8.2, dur, ramp=0.18)}
        <text x="830" y="34" text-anchor="end" font-weight="600" fill="{VERMILION}">Do not pay &#183; 2 flags</text>
        <circle cx="840.5" cy="29.5" r="3.5" fill="{VERMILION}"/>
      </g>
      <g opacity="0">
        {window_opacity(8.1, 10.65, dur, ramp=0.18)}
        <text x="830" y="34" text-anchor="end" font-weight="600" fill="{INK}">Rejected &#183; Audit saved</text>
        <circle cx="840.5" cy="29.5" r="3.5" fill="{INK}"/>
      </g>
    </g>"""

    # Left: Airy GST Tax Invoice with ONLY 5 key lines
    invoice_left = f"""
    <!-- Left: Crisp GST Invoice Paper -->
    <g filter="url(#paperShadow)">
      <rect x="36" y="70" width="378" height="356" rx="6" fill="{SHEET}" stroke="{RULE}" stroke-width="1"/>
    </g>

    <g clip-path="url(#invoiceSheetClip)">
      <!-- 1. Supplier -->
      <text x="60" y="99" font-size="12.5" fill="{INK_MUTED}">Supplier</text>
      <text x="390" y="99" text-anchor="end" font-size="12.5" fill="{INK_MUTED}">Tax invoice &#183; Delhi (07)</text>
      <text x="60" y="125" font-size="18" font-weight="700" fill="{INK}" letter-spacing="-0.2">Shree Balaji Traders</text>
      <text x="390" y="124" text-anchor="end" font-size="13" fill="{INK_MID}">18 Dec 2026</text>

      <line x1="60" y1="143" x2="390" y2="143" stroke="{RULE_SOFT}" stroke-width="1"/>

      <!-- 2. GSTIN -->
      <text x="60" y="167" font-size="12.5" fill="{INK_MUTED}">GSTIN</text>
      <text x="60" y="191" font-family="{FONT_MONO}" font-size="16" font-weight="700" fill="{INK}" letter-spacing="0.2">07AABCS1429B1Z3</text>

      <!-- Surgical vermilion callout 1: Invalid check digit (t=3.4s) -->
      <g opacity="0">
        {reveal_opacity(3.4, 0.16, fo_s, fo_e, dur)}
        <line x1="60" y1="197" x2="210" y2="197" stroke="{VERMILION}" stroke-width="2" stroke-linecap="round" stroke-dasharray="155" stroke-dashoffset="155">
          {anim("stroke-dashoffset", [155, 155, 0, 0, 155], [0.0, 3.4, 3.85, fo_s, dur], dur)}
        </line>
        <text x="390" y="190" text-anchor="end" font-size="13" font-weight="600" fill="{VERMILION}">Check digit W, not 3</text>
      </g>

      <line x1="60" y1="213" x2="390" y2="213" stroke="{RULE_SOFT}" stroke-width="1"/>

      <!-- 3. Invoice number -->
      <text x="60" y="237" font-size="12.5" fill="{INK_MUTED}">Invoice</text>
      <text x="60" y="261" font-family="{FONT_MONO}" font-size="16" font-weight="700" fill="{INK}">INV-2026-0418</text>

      <!-- Surgical vermilion callout 2: Duplicate invoice (t=4.1s) -->
      <g opacity="0">
        {reveal_opacity(4.1, 0.16, fo_s, fo_e, dur)}
        <line x1="60" y1="267" x2="184" y2="267" stroke="{VERMILION}" stroke-width="2" stroke-linecap="round" stroke-dasharray="128" stroke-dashoffset="128">
          {anim("stroke-dashoffset", [128, 128, 0, 0, 128], [0.0, 4.1, 4.55, fo_s, dur], dur)}
        </line>
        <text x="390" y="260" text-anchor="end" font-size="13" font-weight="600" fill="{VERMILION}">Paid 14 Dec &#183; duplicate</text>
      </g>

      <line x1="60" y1="283" x2="390" y2="283" stroke="{RULE_SOFT}" stroke-width="1"/>

      <!-- 4. Grand total -->
      <text x="60" y="309" font-size="12.5" fill="{INK_MUTED}">Grand total</text>
      <text x="60" y="331" font-size="13" fill="{INK_MID}">&#8377;42,000 + 18% GST</text>
      <text x="390" y="329" text-anchor="end" font-family="{FONT_MONO}" font-size="24" font-weight="700" fill="{INK}">&#8377;49,560</text>

      <line x1="60" y1="350" x2="390" y2="350" stroke="{RULE_SOFT}" stroke-width="1"/>

      <!-- 5. Amount in words -->
      <text x="60" y="375" font-size="12.5" fill="{INK_MUTED}">Amount in words</text>
      <text x="60" y="398" font-size="13.5" fill="{INK_MID}">Forty-nine thousand five hundred sixty only</text>

      <!-- Clean vertical scan hairline sweeping down (0.3s -> 1.85s) -->
      <g opacity="0">
        {window_opacity(0.28, 1.92, dur, ramp=0.14)}
        <g>
          {anim_transform("translate", ["0 0", "0 0", "0 356", "0 356"], [0.0, 0.3, 1.88, dur], dur)}
          <rect x="36" y="42" width="378" height="28" fill="url(#scanWash)"/>
          <line x1="36" y1="70" x2="414" y2="70" stroke="{INDIGO}" stroke-width="1.5"/>
        </g>
      </g>
    </g>"""

    # Right: Calm, spacious verdict sheet directly on archival paper
    check_specs = [
        (2.1, True, "Totals & 18% GST (paise)", "PASS"),
        (2.7, True, "Amount in words", "PASS"),
        (3.4, False, "GSTIN mod-36 checksum", "FAIL"),
        (4.1, False, "Duplicate invoice lookup", "FAIL"),
    ]

    check_rows_svg = []
    for idx, (t_on, ok, label, status) in enumerate(check_specs):
        ry = 148 + idx * 33
        status_color = MOSS if ok else VERMILION
        text_color = INK if ok else VERMILION
        tick = (
            f'<rect x="444" y="{ry - 11}" width="2.5" height="14" rx="1" fill="{VERMILION}"/>'
            if not ok
            else ""
        )
        check_rows_svg.append(
            f"""
      <!-- Row {idx + 1} base pending -->
      <g>
        {hide_on_reveal(t_on, 0.14, fo_s, fo_e, dur)}
        <text x="444" y="{ry}" font-size="13.5" fill="{INK_FAINT}">{esc(label)}</text>
        <text x="844" y="{ry}" text-anchor="end" font-family="{FONT_MONO}" font-size="13" fill="{INK_FAINT}">&#8212;</text>
      </g>
      <!-- Row {idx + 1} verified -->
      <g opacity="0">
        {reveal_opacity(t_on, 0.18, fo_s, fo_e, dur)}
        {tick}
        <text x="{454 if not ok else 444}" y="{ry}" font-size="13.5" font-weight="{600 if not ok else 500}" fill="{text_color}">{esc(label)}</text>
        <text x="844" y="{ry}" text-anchor="end" font-family="{FONT_MONO}" font-size="13" font-weight="700" fill="{status_color}">{status}</text>
      </g>
      <line x1="444" y1="{ry + 11}" x2="844" y2="{ry + 11}" stroke="{RULE_SOFT}" stroke-width="1"/>"""
        )

    voice_bars = audio_bars(
        x0=460,
        y_mid=297,
        count=5,
        bar_w=2.8,
        gap=3.2,
        max_h=12,
        color=INDIGO,
        active_start=5.55,
        active_end=7.7,
        dur=dur,
    )

    verdict_right = f"""
    <!-- Right: Calm Editorial Verdict Sheet -->
    <!-- Pre-verdict heading (0 -> 4.7s) -->
    <g>
      {hide_on_reveal(4.75, 0.18, fo_s, fo_e, dur)}
      <text x="444" y="92" font-size="19" font-weight="700" fill="{INK}" letter-spacing="-0.2">Verification</text>
      <text x="444" y="114" font-size="13.5" fill="{INK_MUTED}">Checking arithmetic, GSTIN, and past bills</text>
    </g>

    <!-- Post-verdict stamp heading (t=4.8s) -->
    <g opacity="0">
      {reveal_opacity(4.78, 0.2, fo_s, fo_e, dur)}
      <rect x="444" y="74" width="3" height="44" rx="1.5" fill="{VERMILION}"/>
      <text x="458" y="93" font-size="19" font-weight="700" fill="{VERMILION}" letter-spacing="-0.2">DO NOT PAY</text>
      <text x="844" y="92" text-anchor="end" font-family="{FONT_MONO}" font-size="13" font-weight="700" fill="{VERMILION}">HIGH RISK</text>
      <text x="458" y="115" font-size="13.5" fill="{INK_MID}">2 hard flags caught by backend code</text>
    </g>

    <!-- 4 clean check rows -->
    <g>
      {"".join(check_rows_svg)}
    </g>

    <!-- Quiet Hindi voice line (t=5.4s) -->
    <g>
      <rect x="444" y="276" width="400" height="84" rx="6" fill="{WASH}"/>
      <!-- Pending placeholder -->
      <g>
        {hide_on_reveal(5.4, 0.18, fo_s, fo_e, dur)}
        <text x="462" y="322" font-size="13.5" fill="{INK_FAINT}">Waiting for verified flags before speaking...</text>
      </g>
      <!-- Spoken Hinglish response -->
      <g opacity="0">
        {reveal_opacity(5.42, 0.2, fo_s, fo_e, dur)}
        {voice_bars}
        <text x="498" y="301" font-size="12.5" font-weight="600" fill="{INK_MUTED}">Munim &#183; Hindi voice</text>
        <text x="460" y="325" font-size="13.5" font-weight="500" fill="{INK}">&quot;Mat pay kijiye &#8212; GSTIN galat hai, aur ye bill</text>
        <text x="460" y="345" font-size="13.5" font-weight="500" fill="{INK}">14 Dec ko pay ho chuka hai.&quot;</text>
      </g>
    </g>

    <!-- Owner decision row -->
    <g>
      <!-- Approve button (dims once Reject is pressed at t=8.1s) -->
      <g>
        {anim("opacity", [1, 1, 0.38, 0.38, 1], [0.0, 8.05, 8.25, fo_s, dur], dur)}
        <rect x="444" y="382" width="102" height="40" rx="6" fill="{SHEET}" stroke="{RULE_STRONG}" stroke-width="1"/>
        <text x="495" y="407" text-anchor="middle" font-size="14" font-weight="600" fill="{INK_MID}">Approve</text>
      </g>

      <!-- Reject button (outline state before press) -->
      <g>
        <rect x="558" y="382" width="104" height="40" rx="6" fill="{SHEET}" stroke="{VERMILION}" stroke-width="1.4"/>
        <text x="610" y="407" text-anchor="middle" font-size="14" font-weight="600" fill="{VERMILION}">Reject</text>
      </g>

      <!-- Reject button (filled vermilion state after press at t=8.15s) -->
      <g opacity="0">
        {reveal_opacity(8.12, 0.14, fo_s, fo_e, dur)}
        <rect x="558" y="382" width="104" height="40" rx="6" fill="{VERMILION}"/>
        <text x="610" y="407" text-anchor="middle" font-size="14" font-weight="600" fill="#FFFFFF">Rejected</text>
      </g>

      <!-- Subtle press ring -->
      <circle cx="610" cy="402" r="8" fill="none" stroke="{VERMILION}" stroke-width="1.8" opacity="0">
        {anim("r", [6, 6, 26, 30, 6], [0.0, 8.0, 8.3, 8.5, dur], dur)}
        {anim("opacity", [0, 0, 0.65, 0, 0], [0.0, 7.99, 8.06, 8.5, dur], dur)}
      </circle>

      <!-- Right status beside buttons -->
      <g>
        {hide_on_reveal(8.12, 0.14, fo_s, fo_e, dur)}
        <text x="844" y="400" text-anchor="end" font-size="13.5" font-weight="500" fill="{INK_MID}">Owner decides</text>
        <text x="844" y="417" text-anchor="end" font-size="12.5" fill="{INK_MUTED}">No auto-payment</text>
      </g>
      <g opacity="0">
        {reveal_opacity(8.18, 0.18, fo_s, fo_e, dur)}
        <text x="844" y="400" text-anchor="end" font-size="13.5" font-weight="700" fill="{INK}">Rejected &#183; Logged</text>
        <text x="844" y="417" text-anchor="end" font-family="{FONT_MONO}" font-size="12.5" fill="{INK_MUTED}">Firestore &#183; 12:04 IST</text>
      </g>
    </g>"""

    return studio_sheet(
        title="Munim GST invoice check and Hindi voice verdict",
        desc=(
            "Editorial illustration of Munim scanning a Shree Balaji Traders GST invoice, "
            "flagging an invalid GSTIN check digit and duplicate bill in integer paise, "
            "speaking a plain Hindi warning, and logging the owner's Reject tap to Firestore."
        ),
        defs_extra=defs_extra,
        header_right=header_right,
        header_subtitle="Bill verification",
        body_inner=invoice_left + verdict_right,
    )


# ---------------------------------------------------------------------------
# SVG 2: checks.svg (880x460, dur="10s")
# ---------------------------------------------------------------------------
def build_checks() -> str:
    dur = 10.0
    fo_s, fo_e = 9.1, 9.7

    defs_extra = """
    <clipPath id="verdictTrackClip">
      <rect x="116" y="414" width="330" height="8" rx="4"/>
    </clipPath>"""

    header_right = (
        f'<text x="844" y="34" text-anchor="end" font-size="13" font-weight="500" '
        f'fill="{INK_MUTED}">Zero LLM math</text>'
    )

    # Band 1: Extracted bill strings (x=36..268)
    raw_fields = [
        ("supplier", "Shree Balaji", False),
        ("gstin", "07AABCS1429B1Z3", True),
        ("invoice", "INV-2026-0418", True),
        ("subtotal", '"42000.00"', False),
        ("cgst / sgst", '"3780" / "3780"', False),
        ("total", '"49560.00"', False),
    ]

    band1_rows = []
    for idx, (k, v, flagged) in enumerate(raw_fields):
        ry = 149 + idx * 36
        val_color = INDIGO if k == "total" else INK
        band1_rows.append(
            f"""
      <text x="52" y="{ry}" font-size="12.5" fill="{INK_MUTED}">{esc(k)}</text>
      <text x="252" y="{ry}" text-anchor="end" font-family="{FONT_MONO}" font-size="13" font-weight="{700 if k == 'total' else 600}" fill="{val_color}">{esc(v)}</text>"""
        )
        if flagged:
            t_flag = 2.4 if k == "gstin" else 4.2
            band1_rows.append(
                f"""
      <text x="252" y="{ry}" text-anchor="end" font-family="{FONT_MONO}" font-size="13" font-weight="700" fill="{VERMILION}" opacity="0">
        {reveal_opacity(t_flag, 0.16, fo_s, fo_e, dur)}
        {esc(v)}
      </text>"""
            )
        if idx < len(raw_fields) - 1:
            band1_rows.append(
                f'<line x1="52" y1="{ry + 13}" x2="252" y2="{ry + 13}" stroke="{RULE_SOFT}" stroke-width="1"/>'
            )

    band1 = f"""
    <!-- Band 1: Extracted bill strings -->
    <text x="36" y="84" font-size="15" font-weight="700" fill="{INK}">Gemini reads</text>
    <text x="36" y="105" font-size="13" fill="{INK_MUTED}">Extracted bill strings</text>

    <g filter="url(#paperShadow)">
      <rect x="36" y="122" width="232" height="236" rx="6" fill="{SHEET}" stroke="{RULE}" stroke-width="1"/>
    </g>
    <!-- Active indigo frame pulse on extraction -->
    <rect x="36" y="122" width="232" height="236" rx="6" fill="none" stroke="{INDIGO}" stroke-width="1.5" opacity="0">
      {window_opacity(0.2, 1.35, dur, ramp=0.2, peak=0.9)}
    </rect>
    {"".join(band1_rows)}"""

    # Vertical divider 1 + transfer dot
    divider1 = f"""
    <line x1="286" y1="70" x2="286" y2="366" stroke="{RULE}" stroke-width="1"/>
    <circle cx="274" cy="240" r="3" fill="{INDIGO}" opacity="0">
      {anim("cx", [274, 274, 298, 298], [0.0, 0.9, 1.45, dur], dur)}
      {window_opacity(0.88, 1.48, dur, ramp=0.14)}
    </circle>"""

    # Band 2: BigInt paise boundary (x=304..460)
    band2 = f"""
    <!-- Band 2: BigInt paise boundary -->
    <text x="304" y="84" font-size="15" font-weight="700" fill="{INK}">Paise boundary</text>
    <text x="304" y="105" font-size="13" fill="{INK_MUTED}">Exact integer cast</text>

    <g filter="url(#paperShadow)">
      <rect x="304" y="148" width="156" height="184" rx="6" fill="{SHEET}" stroke="{RULE}" stroke-width="1"/>
    </g>
    <rect x="304" y="148" width="156" height="184" rx="6" fill="none" stroke="{INDIGO}" stroke-width="1.5" opacity="0">
      {window_opacity(1.3, 2.45, dur, ramp=0.2, peak=0.95)}
    </rect>

    <text x="382" y="183" text-anchor="middle" font-family="{FONT_MONO}" font-size="13.5" fill="{INK_MID}">&quot;49560.00&quot;</text>
    <line x1="382" y1="196" x2="382" y2="228" stroke="{RULE_STRONG}" stroke-width="1.2"/>
    <circle cx="382" cy="198" r="3" fill="{INDIGO}" opacity="0">
      {anim("cy", [198, 198, 226, 226], [0.0, 1.45, 2.05, dur], dur)}
      {window_opacity(1.42, 2.1, dur, ramp=0.1)}
    </circle>

    <text x="382" y="259" text-anchor="middle" font-family="{FONT_MONO}" font-size="21" font-weight="700" fill="{INK}">4956000n</text>
    <text x="382" y="283" text-anchor="middle" font-size="13" font-weight="500" fill="{INDIGO}">BigInt paise</text>
    <line x1="324" y1="298" x2="440" y2="298" stroke="{RULE_SOFT}" stroke-width="1"/>
    <text x="382" y="317" text-anchor="middle" font-size="12.5" fill="{INK_MUTED}">No floating point</text>"""

    # Vertical divider 2 + transfer dot
    divider2 = f"""
    <line x1="478" y1="70" x2="478" y2="366" stroke="{RULE}" stroke-width="1"/>
    <circle cx="466" cy="240" r="3" fill="{INDIGO}" opacity="0">
      {anim("cx", [466, 466, 490, 490], [0.0, 1.9, 2.4, dur], dur)}
      {window_opacity(1.88, 2.42, dur, ramp=0.14)}
    </circle>"""

    # Band 3: 6 crisp check rows (x=496..844)
    six_checks = [
        (2.4, False, "GSTIN mod-36 checksum", "FAIL"),
        (3.0, True, "Line-item & grand total math", "PASS"),
        (3.6, True, "GST slab & intra-state split", "PASS"),
        (4.2, False, "Firestore duplicate lookup", "FAIL"),
        (4.8, True, "Indian lakh / crore words", "PASS"),
        (5.4, True, "Supplier history anomaly", "PASS"),
    ]

    check_rows = []
    for idx, (t_on, ok, label, status) in enumerate(six_checks):
        ry = 148 + idx * 38
        st_color = MOSS if ok else VERMILION
        lbl_color = INK if ok else VERMILION
        tick = (
            f'<rect x="496" y="{ry - 11}" width="2.5" height="14" rx="1" fill="{VERMILION}"/>'
            if not ok
            else ""
        )
        check_rows.append(
            f"""
      <g>
        {hide_on_reveal(t_on, 0.14, fo_s, fo_e, dur)}
        <text x="496" y="{ry}" font-size="13.5" fill="{INK_FAINT}">{esc(label)}</text>
        <text x="844" y="{ry}" text-anchor="end" font-family="{FONT_MONO}" font-size="13" fill="{INK_FAINT}">&#8212;</text>
      </g>
      <g opacity="0">
        {reveal_opacity(t_on, 0.18, fo_s, fo_e, dur)}
        {tick}
        <text x="{506 if not ok else 496}" y="{ry}" font-size="13.5" font-weight="{600 if not ok else 500}" fill="{lbl_color}">{esc(label)}</text>
        <text x="844" y="{ry}" text-anchor="end" font-family="{FONT_MONO}" font-size="13" font-weight="700" fill="{st_color}">{status}</text>
      </g>"""
        )
        if idx < len(six_checks) - 1:
            check_rows.append(
                f'<line x1="496" y1="{ry + 14}" x2="844" y2="{ry + 14}" stroke="{RULE_SOFT}" stroke-width="1"/>'
            )

    band3 = f"""
    <!-- Band 3: 6 Deterministic Checks -->
    <text x="496" y="84" font-size="15" font-weight="700" fill="{INK}">Code checks</text>
    <text x="496" y="105" font-size="13" fill="{INK_MUTED}">Six independent backend rules</text>
    {"".join(check_rows)}"""

    # Bottom clean verdict bar
    verdict_bar = f"""
    <!-- Bottom Verdict Bar -->
    <line x1="36" y1="386" x2="844" y2="386" stroke="{RULE}" stroke-width="1"/>
    <text x="36" y="423" font-size="13.5" font-weight="600" fill="{INK_MID}">Risk score</text>

    <!-- Crisp monochrome-to-vermilion progress track -->
    <rect x="116" y="414" width="330" height="8" rx="4" fill="#E8E5DC"/>
    <g clip-path="url(#verdictTrackClip)">
      <rect x="116" y="414" width="0" height="8" fill="{VERMILION}">
        {anim("width", [0, 0, 165, 175, 310, 310, 0, 0], [0.0, 2.38, 2.75, 4.18, 4.65, fo_s, fo_e, dur], dur)}
      </rect>
    </g>
    <line x1="226" y1="413" x2="226" y2="423" stroke="{PAPER}" stroke-width="2"/>
    <line x1="336" y1="413" x2="336" y2="423" stroke="{PAPER}" stroke-width="2"/>

    <text x="171" y="438" text-anchor="middle" font-size="12" fill="{INK_MUTED}">Low</text>
    <text x="281" y="438" text-anchor="middle" font-size="12" fill="{INK_MUTED}">Medium</text>
    <g>
      {hide_on_reveal(4.5, 0.16, fo_s, fo_e, dur)}
      <text x="391" y="438" text-anchor="middle" font-size="12" fill="{INK_MUTED}">High</text>
    </g>
    <g opacity="0">
      {reveal_opacity(4.52, 0.18, fo_s, fo_e, dur)}
      <text x="391" y="438" text-anchor="middle" font-size="12" font-weight="700" fill="{VERMILION}">High</text>
    </g>

    <!-- Verdict text right -->
    <g>
      {hide_on_reveal(5.6, 0.16, fo_s, fo_e, dur)}
      <text x="844" y="423" text-anchor="end" font-size="13.5" fill="{INK_MUTED}">Scoring 6 deterministic checks...</text>
    </g>
    <g opacity="0">
      {reveal_opacity(5.65, 0.2, fo_s, fo_e, dur)}
      <text x="844" y="423" text-anchor="end" font-size="14.5" font-weight="700" fill="{VERMILION}">HIGH RISK &#183; 2 hard flags &#183; Do not pay</text>
    </g>"""

    return studio_sheet(
        title="Gemini reads, code checks the money in BigInt paise",
        desc=(
            "Three-band architecture showing Gemini extracting raw bill strings, "
            "backend code casting totals to BigInt paise (4956000n), running six "
            "deterministic checks, and producing a reproducible HIGH RISK verdict."
        ),
        defs_extra=defs_extra,
        header_right=header_right,
        header_subtitle="Gemini reads. Code checks the money.",
        body_inner=band1 + divider1 + band2 + divider2 + band3 + verdict_bar,
    )


# ---------------------------------------------------------------------------
# SVG 3: voice-approve.svg (880x460, dur="10s")
# ---------------------------------------------------------------------------
def build_voice_approve() -> str:
    dur = 10.0
    fo_s, fo_e = 9.1, 9.7

    header_right = (
        f'<text x="844" y="34" text-anchor="end" font-family="{FONT_MONO}" '
        f'font-size="13" fill="{INK_MID}">INV-2026-0418 &#183; &#8377;49,560</text>'
    )

    owner_bars = audio_bars(
        x0=344,
        y_mid=86,
        count=9,
        bar_w=3.0,
        gap=4.5,
        max_h=16,
        color=INDIGO,
        active_start=0.35,
        active_end=2.0,
        dur=dur,
    )

    munim_bars = audio_bars(
        x0=776,
        y_mid=86,
        count=9,
        bar_w=3.0,
        gap=4.5,
        max_h=16,
        color=INDIGO,
        active_start=4.35,
        active_end=6.5,
        dur=dur,
    )

    # Stage 1 (Left): Owner speaks -> gemini-4-live tool call -> verified JSON
    stage1 = f"""
    <!-- Stage 1 (Left): Owner voice & backend tool call -->
    <text x="36" y="90" font-size="13" font-weight="600" fill="{INK_MUTED}">Owner &#183; Hindi voice</text>
    {owner_bars}

    <!-- Owner spoken prompt -->
    <g>
      {hide_on_reveal(0.3, 0.14, fo_s, fo_e, dur)}
      <text x="36" y="128" font-size="22" font-weight="700" fill="{INK_FAINT}" letter-spacing="-0.3">&quot;Ye bill pay karun?&quot;</text>
    </g>
    <g opacity="0">
      {reveal_opacity(0.32, 0.18, fo_s, fo_e, dur)}
      <text x="36" y="128" font-size="22" font-weight="700" fill="{INK}" letter-spacing="-0.3">&quot;Ye bill pay karun?&quot;</text>
    </g>
    <text x="36" y="152" font-size="13" fill="{INK_MID}">Shree Balaji Traders &#183; &#8377;49,560</text>

    <!-- Quiet vertical flow connector into tool call -->
    <line x1="48" y1="166" x2="48" y2="202" stroke="{RULE_STRONG}" stroke-width="1.2"/>
    <circle cx="48" cy="168" r="3" fill="{INDIGO}" opacity="0">
      {anim("cy", [168, 168, 200, 200], [0.0, 1.85, 2.55, dur], dur)}
      {window_opacity(1.82, 2.6, dur, ramp=0.1)}
    </circle>
    <text x="64" y="188" font-size="13" fill="{INK_MUTED}"><tspan font-family="{FONT_MONO}" font-weight="600" fill="{INDIGO}">gemini-4-live</tspan> calls backend tool</text>

    <!-- Verified JSON Card (clean light sheet, no heavy dark terminal) -->
    <g filter="url(#paperShadow)">
      <rect x="36" y="206" width="376" height="218" rx="6" fill="{SHEET}" stroke="{RULE}" stroke-width="1"/>
    </g>
    <rect x="36" y="206" width="376" height="218" rx="6" fill="none" stroke="{INDIGO}" stroke-width="1.5" opacity="0">
      {window_opacity(2.4, 4.15, dur, ramp=0.2, peak=0.9)}
    </rect>

    <!-- Tool signature header -->
    <text x="54" y="234" font-family="{FONT_MONO}" font-size="13.5" font-weight="700" fill="{INDIGO}">get_invoice_verdict(&quot;INV-2026-0418&quot;)</text>
    <line x1="36" y1="248" x2="412" y2="248" stroke="{RULE_SOFT}" stroke-width="1"/>

    <!-- Pending JSON state -->
    <g>
      {hide_on_reveal(2.75, 0.16, fo_s, fo_e, dur)}
      <text x="54" y="318" font-size="13.5" fill="{INK_FAINT}">Fetching code-verified verdict...</text>
    </g>

    <!-- Verified JSON payload (t=2.8s) -->
    <g opacity="0" font-family="{FONT_MONO}" font-size="13.5">
      {reveal_opacity(2.78, 0.2, fo_s, fo_e, dur)}
      <text x="54" y="276" fill="{INK_MUTED}">{{</text>
      <text x="72" y="302" fill="{INK_MID}">&quot;verdict&quot;: <tspan fill="{VERMILION}" font-weight="700">&quot;HIGH_RISK&quot;</tspan>,</text>
      <text x="72" y="328" fill="{INK_MID}">&quot;paise&quot;: <tspan fill="{INK}" font-weight="700">4956000</tspan>,</text>
      <text x="72" y="354" fill="{INK_MID}">&quot;flags&quot;: <tspan fill="{VERMILION}">[&quot;bad_gstin&quot;, &quot;duplicate&quot;]</tspan></text>
      <text x="54" y="380" fill="{INK_MUTED}">}}</text>
    </g>

    <line x1="54" y1="394" x2="394" y2="394" stroke="{RULE_SOFT}" stroke-width="1"/>
    <text x="54" y="413" font-size="12.5" fill="{INK_MUTED}">Verified backend facts &#183; voice model cannot alter totals</text>"""

    # Center hairline divider
    center_rule = f"""
    <line x1="440" y1="70" x2="440" y2="424" stroke="{RULE}" stroke-width="1"/>
    <circle cx="420" cy="315" r="3" fill="{INDIGO}" opacity="0">
      {anim("cx", [420, 420, 460, 460], [0.0, 3.7, 4.2, dur], dur)}
      {window_opacity(3.68, 4.22, dur, ramp=0.14)}
    </circle>"""

    # Stage 2 (Right): Spoken Hinglish response -> Owner decision gate
    stage2 = f"""
    <!-- Stage 2 (Right): Spoken reply & Owner decision gate -->
    <text x="468" y="90" font-size="13" font-weight="600" fill="{INK_MUTED}">Munim &#183; Spoken reply</text>
    {munim_bars}

    <!-- Spoken Hinglish response surface -->
    <rect x="468" y="106" width="376" height="136" rx="6" fill="{WASH}"/>
    <g>
      {hide_on_reveal(4.2, 0.16, fo_s, fo_e, dur)}
      <text x="488" y="178" font-size="13.5" fill="{INK_FAINT}">Waiting for get_invoice_verdict()...</text>
    </g>
    <g opacity="0">
      {reveal_opacity(4.24, 0.2, fo_s, fo_e, dur)}
      <text x="488" y="140" font-size="15" font-weight="500" fill="{INK}"><tspan fill="{VERMILION}" font-weight="700">&quot;Mat pay kijiye.</tspan> GSTIN ka check</text>
      <text x="488" y="166" font-size="15" font-weight="500" fill="{INK}">digit galat hai, aur ye bill 14 Dec</text>
      <text x="488" y="192" font-size="15" font-weight="500" fill="{INK}">ko pehle pay ho chuka hai.&quot;</text>
      <text x="488" y="224" font-size="12.5" fill="{INK_MUTED}">Narrates only verified tool output</text>
    </g>

    <line x1="468" y1="264" x2="844" y2="264" stroke="{RULE}" stroke-width="1"/>

    <!-- Human Decision Gate -->
    <text x="468" y="294" font-size="15" font-weight="700" fill="{INK}">Owner decision</text>
    <text x="468" y="315" font-size="13" fill="{INK_MUTED}">Nothing moves without an explicit tap</text>

    <!-- Approve button -->
    <g>
      {anim("opacity", [1, 1, 0.36, 0.36, 1], [0.0, 7.15, 7.35, fo_s, dur], dur)}
      <rect x="468" y="334" width="178" height="42" rx="6" fill="{SHEET}" stroke="{RULE_STRONG}" stroke-width="1"/>
      <text x="557" y="360" text-anchor="middle" font-size="14.5" font-weight="600" fill="{INK_MID}">Approve</text>
    </g>

    <!-- Reject button (outline before tap) -->
    <g>
      <rect x="666" y="334" width="178" height="42" rx="6" fill="{SHEET}" stroke="{VERMILION}" stroke-width="1.5"/>
      <text x="755" y="360" text-anchor="middle" font-size="14.5" font-weight="600" fill="{VERMILION}">Reject</text>
    </g>

    <!-- Reject button (filled vermilion after tap at t=7.25s) -->
    <g opacity="0">
      {reveal_opacity(7.24, 0.14, fo_s, fo_e, dur)}
      <rect x="666" y="334" width="178" height="42" rx="6" fill="{VERMILION}"/>
      <text x="755" y="360" text-anchor="middle" font-size="14.5" font-weight="600" fill="#FFFFFF">Rejected</text>
    </g>

    <!-- Subtle press ring on Reject -->
    <circle cx="755" cy="355" r="8" fill="none" stroke="{VERMILION}" stroke-width="1.8" opacity="0">
      {anim("r", [6, 6, 28, 32, 6], [0.0, 7.12, 7.42, 7.62, dur], dur)}
      {anim("opacity", [0, 0, 0.65, 0, 0], [0.0, 7.11, 7.18, 7.62, dur], dur)}
    </circle>

    <!-- Audit trail status line -->
    <g>
      {hide_on_reveal(7.35, 0.15, fo_s, fo_e, dur)}
      <text x="468" y="410" font-size="13" fill="{INK_MUTED}">Waiting for owner tap...</text>
    </g>
    <g opacity="0">
      {reveal_opacity(7.4, 0.2, fo_s, fo_e, dur)}
      <circle cx="473" cy="405.5" r="3.5" fill="{MOSS}"/>
      <text x="486" y="410" font-family="{FONT_MONO}" font-size="13.5" font-weight="700" fill="{INK}">Rejected &#183; 12:04 IST</text>
      <text x="844" y="410" text-anchor="end" font-size="13" fill="{INK_MID}">Saved to Firestore</text>
    </g>"""

    return studio_sheet(
        title="Munim Gemini Live voice check and owner approval gate",
        desc=(
            "Two-stage workflow showing the owner asking in Hindi, gemini-4-live "
            "calling get_invoice_verdict() for verified backend JSON, speaking the "
            "grounded Hinglish warning, and saving the owner's Reject tap to Firestore."
        ),
        defs_extra="",
        header_right=header_right,
        header_subtitle="Voice check & approval gate",
        body_inner=stage1 + center_rule + stage2,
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
