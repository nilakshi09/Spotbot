import type { FraudSignal } from '@/types/scan';

const riskStyles = {
  high: { border: 'border-red-500/20', badge: 'bg-red-400/10 text-red-400' },
  medium: { border: 'border-yellow-500/20', badge: 'bg-yellow-400/10 text-yellow-400' },
  low: { border: 'border-green-500/20', badge: 'bg-green-400/10 text-green-400' },
};

const noDataStyle = { border: 'border-white/10', badge: 'bg-white/5 text-gray-400' };

// One card per fraud signal. Signals with no data are shown greyed out as
// "No data" so a missing signal is never mistaken for a clean one.
export function SignalCards({ signals }: { signals: FraudSignal[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {signals.map((signal, i) => {
        const style = signal.insufficientData ? noDataStyle : riskStyles[signal.risk] ?? riskStyles.low;
        return (
          <div
            key={signal.key ?? i}
            className={`bg-[#0d1117] border rounded-xl p-4 ${style.border} ${
              signal.insufficientData ? 'opacity-70' : ''
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-medium text-white">{signal.label}</span>
              <span className={`text-xs font-bold uppercase px-2 py-0.5 rounded-full ${style.badge}`}>
                {signal.insufficientData ? 'No data' : signal.risk}
              </span>
            </div>
            <p className="text-sm text-muted">{signal.value}</p>
            {signal.description && (
              <p className="text-xs text-muted/70 mt-1">{signal.description}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Short note shown when the score is based on only some of the signals
export function DataQualityNote({ used, total }: { used?: number; total?: number }) {
  if (used === undefined || total === undefined || used >= total) return null;
  return (
    <p className="text-xs text-gray-400 mt-3">
      {used < 2 && <span className="font-semibold text-yellow-400">{'Limited data. '}</span>}
      {`Score based on ${used} of ${total} signals. Signals marked “No data” had nothing to measure yet and were left out instead of being counted as clean.`}
    </p>
  );
}
