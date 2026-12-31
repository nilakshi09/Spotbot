import React from 'react';
import { renderToBuffer, Document, Page, Text, View, Image, StyleSheet, Font } from '@react-pdf/renderer';
import type { BrandingConfig } from './white-label.service.js';
import type { toScanReport } from './scan-report.js';

// ─────────────────────────────────────────────────────────────────────────────
// PDF report
//
// Generated on demand and streamed straight to the browser — no file storage
// needed. Built from the same data as the web report (toScanReport), so the
// two always match. Uses a light theme so it prints well and drops into
// client decks.
// ─────────────────────────────────────────────────────────────────────────────

type ScanReport = ReturnType<typeof toScanReport>;

export interface PdfLogo {
  data: Buffer;
  mimeType: string;
}

// Wrap whole words instead of splitting them with hyphens
Font.registerHyphenationCallback((word) => [word]);

const h = React.createElement;

const COLORS = {
  text: '#0f172a',
  muted: '#64748b',
  border: '#e2e8f0',
  panel: '#f8fafc',
  low: '#16a34a',
  medium: '#d97706',
  high: '#dc2626',
  none: '#94a3b8',
};

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, color: COLORS.text, fontFamily: 'Helvetica', backgroundColor: '#ffffff' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  brand: { fontSize: 18, fontFamily: 'Helvetica-Bold' },
  logo: { height: 28, maxWidth: 160, objectFit: 'contain' },
  headerRight: { alignItems: 'flex-end' },
  headerTitle: { fontSize: 11, fontFamily: 'Helvetica-Bold' },
  muted: { color: COLORS.muted },
  account: { marginBottom: 18 },
  accountName: { fontSize: 20, fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  scoreRow: { flexDirection: 'row', marginBottom: 18 },
  scoreBox: { width: 150, padding: 14, borderRadius: 6, borderWidth: 2, marginRight: 14, alignItems: 'center' },
  scoreNumber: { fontSize: 40, fontFamily: 'Helvetica-Bold' },
  scoreLabel: { fontSize: 9, color: COLORS.muted, marginBottom: 4 },
  riskTag: { fontSize: 10, fontFamily: 'Helvetica-Bold', marginTop: 4 },
  summaryBox: { flex: 1, padding: 14, borderRadius: 6, backgroundColor: COLORS.panel },
  sectionTitle: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginBottom: 8 },
  summaryText: { fontSize: 10.5, lineHeight: 1.5 },
  reachRow: { flexDirection: 'row', marginBottom: 18 },
  stat: { flex: 1, padding: 12, borderWidth: 1, borderColor: COLORS.border, borderRadius: 6, marginRight: 8 },
  statValue: { fontSize: 16, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  table: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 6, marginBottom: 8 },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.border, padding: 8 },
  tableRowLast: { flexDirection: 'row', padding: 8 },
  tableHead: { fontFamily: 'Helvetica-Bold', fontSize: 9, color: COLORS.muted },
  colSignal: { width: '26%' },
  colResult: { width: '16%' },
  colFinding: { width: '58%' },
  note: { fontSize: 8.5, color: COLORS.muted, marginBottom: 6 },
  footer: {
    position: 'absolute', bottom: 28, left: 40, right: 40,
    borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8,
    flexDirection: 'row', justifyContent: 'space-between', fontSize: 8, color: COLORS.muted,
  },
});

function riskColor(level: string): string {
  const key = level.toLowerCase() as 'low' | 'medium' | 'high';
  return COLORS[key] ?? COLORS.none;
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}K`;
  return n.toLocaleString('en-US');
}

function ReportPdf({ report, branding, logo }: { report: ScanReport; branding: BrandingConfig; logo?: PdfLogo }) {
  const platformName = report.platform === 'youtube' ? 'YouTube' : 'Instagram';
  const audienceWord = report.platform === 'youtube' ? 'Subscribers' : 'Followers';
  const color = riskColor(report.riskLevel);
  const date = new Date(report.createdAt).toLocaleDateString('en-US', {
    month: 'long', day: 'numeric', year: 'numeric',
  });
  // react-pdf can only embed PNG and JPEG images
  const canEmbedLogo = logo && /image\/(png|jpe?g)/.test(logo.mimeType);
  const signals = report.signals;

  return h(Document, { title: `${branding.companyName} report — @${report.handle}` },
    h(Page, { size: 'A4', style: styles.page },

      // Header
      h(View, { style: styles.header },
        canEmbedLogo
          ? h(Image, { style: styles.logo, src: { data: logo!.data, format: logo!.mimeType.includes('png') ? 'png' : 'jpg' } })
          : h(Text, { style: [styles.brand, { color: branding.primaryColor }] }, branding.companyName),
        h(View, { style: styles.headerRight },
          h(Text, { style: styles.headerTitle }, branding.reportHeaderText),
          h(Text, { style: styles.muted }, date),
        ),
      ),

      // Account
      h(View, { style: styles.account },
        h(Text, { style: styles.accountName }, report.profile.displayName || `@${report.handle}`),
        h(Text, { style: styles.muted },
          `@${report.handle} · ${platformName} · ${formatNumber(report.profile.followers)} ${audienceWord.toLowerCase()}`),
      ),

      // Score + summary
      h(View, { style: styles.scoreRow },
        h(View, { style: [styles.scoreBox, { borderColor: color }] },
          h(Text, { style: styles.scoreLabel }, 'FRAUD SCORE'),
          h(Text, { style: [styles.scoreNumber, { color }] }, String(report.fraudScore)),
          h(Text, { style: styles.muted }, 'out of 100'),
          h(Text, { style: [styles.riskTag, { color }] }, `${report.riskLevel} RISK`),
        ),
        h(View, { style: styles.summaryBox },
          h(Text, { style: styles.sectionTitle }, 'Summary'),
          h(Text, { style: styles.summaryText }, report.riskSummary || 'Analysis complete.'),
        ),
      ),

      // Reach
      h(View, { style: styles.reachRow },
        h(View, { style: styles.stat },
          h(Text, { style: styles.muted }, `Total ${audienceWord.toLowerCase()}`),
          h(Text, { style: styles.statValue }, formatNumber(report.profile.followers)),
        ),
        h(View, { style: styles.stat },
          h(Text, { style: styles.muted }, 'Estimated real reach'),
          h(Text, { style: styles.statValue }, report.realReach ? formatNumber(report.realReach.estimatedReal) : 'Not enough data'),
        ),
        h(View, { style: [styles.stat, { marginRight: 0 }] },
          h(Text, { style: styles.muted }, 'Real audience'),
          h(Text, { style: styles.statValue }, report.realReach ? `${report.realReach.percentage}%` : 'Not enough data'),
        ),
      ),

      // Signals
      h(Text, { style: styles.sectionTitle }, 'Signal breakdown'),
      h(View, { style: styles.table },
        h(View, { style: styles.tableRow },
          h(Text, { style: [styles.tableHead, styles.colSignal] }, 'SIGNAL'),
          h(Text, { style: [styles.tableHead, styles.colResult] }, 'RESULT'),
          h(Text, { style: [styles.tableHead, styles.colFinding] }, 'FINDING'),
        ),
        ...signals.map((signal, i) =>
          h(View, { key: signal.key, style: i === signals.length - 1 ? styles.tableRowLast : styles.tableRow },
            h(Text, { style: [styles.colSignal, { fontFamily: 'Helvetica-Bold' }] }, signal.label),
            h(Text, {
              style: [styles.colResult, {
                fontFamily: 'Helvetica-Bold',
                color: signal.insufficientData ? COLORS.none : riskColor(signal.risk),
              }],
            }, signal.insufficientData ? 'NO DATA' : `${signal.risk.toUpperCase()} (${signal.score})`),
            h(Text, { style: styles.colFinding }, signal.value),
          ),
        ),
      ),
      report.signalsUsed < report.signalsTotal
        ? h(Text, { style: styles.note },
            `Score based on ${report.signalsUsed} of ${report.signalsTotal} signals. ` +
            'Signals marked NO DATA had nothing to measure yet and were left out of the score.')
        : null,
      h(Text, { style: styles.note },
        'Based on publicly available data at the time of the scan. A fraud score is an indicator, not proof.'),

      // Footer
      h(View, { style: styles.footer, fixed: true },
        h(Text, null, branding.reportFooterText),
        branding.hidePoweredBySpotbot ? null : h(Text, null, 'Powered by SpotBot'),
      ),
    ),
  );
}

export class PdfService {
  async renderReport(report: ScanReport, branding: BrandingConfig, logo?: PdfLogo): Promise<Buffer> {
    const doc = ReportPdf({ report, branding, logo });
    return renderToBuffer(doc as unknown as React.ReactElement<import('@react-pdf/renderer').DocumentProps>);
  }
}

export const pdfService = new PdfService();
