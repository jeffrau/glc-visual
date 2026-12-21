// The same public Python calls build native and WebAssembly runs. Embed the
// structured input as quoted JSON literals, including all user-supplied names.
export function pythonData(data) {
  return 'json.loads(\n' + JSON.stringify(data, null, 2).split('\n').map(
    line => '    ' + JSON.stringify(line + '\n')).join('\n') + '\n)';
}

export function runScript(bridge, spec, version) {
  const cut = bridge.indexOf('\ndef run(run_spec,');
  if (cut < 0) throw new Error('Missing model builder in bridge');
  const code = bridge.slice(bridge.indexOf('from fractions'), cut)
    .replace(/^(from tempfile .*|from time .*|import sys|import traceback)\n/gm, '');
  return `# Reproduce with general-linked-cluster==${version}
${code}
spec = ${pythonData(spec)}
calc = calculation(spec)
result = calc.run(threads=1)
result.save(Path("result.json"))
`;
}

export function seriesScript(name, spec, logSource) {
  const panel = spec.panels[0];
  const traces = panel.traces.filter(t => !t.hidden).map(t => ({...t.source, color:t.style.color}));
  return `# Save the original GLC result next to this script. Pass its filename on the command line.
import json
import sys
import glc
import matplotlib.pyplot as plt

settings = ${pythonData({ name: logSource || name, free:!!logSource, traces, range: panel.x.range, yrange: panel.y.range, variable: panel.x.variable,
    xlabel: panel.x.label, ylabel: panel.y.label, legend: panel.legend.show, grid: spec.style.grid })}
r = glc.Result.load(sys.argv[1])
s = r.series(settings["name"])
if isinstance(s, glc.ExactSeries):
    s = s.to_numeric()
lo, hi = settings["range"]
x = [lo + (hi-lo)*i/400 for i in range(401)]
v = [1/t for t in x] if settings["variable"] == "T" else x
fig, ax = plt.subplots(figsize=(${spec.size.width}, ${spec.size.height}), layout="constrained")
for trace in settings["traces"]:
    if trace["kind"] == "data":
        d = trace["data"]
        ax.errorbar(d["x"], d["y"], xerr=d["dx"], yerr=d["dy"], fmt="o", color=trace["color"], label="Data")
    elif trace["kind"] == "partial-sum":
        n = trace["order"]
        y = s.truncate(n).evaluate(v)
        if settings["free"]:
            y = [-a/t for a, t in zip(y, v)]
        ax.plot(x, y, color=trace["color"], label=f"$n = {n}$")
    elif trace["kind"] == "approximant":
        m, n = trace["m"], trace["n"]
        fit = (s.dlog_pade if trace["method"] == "dlog" else s.pade)(m, n)
        poles = [z.real for z in fit.poles if abs(z.imag) < 1e-9*(1+abs(z.real))]
        if trace["method"] == "dlog" and fit.origin_power:
            poles.append(0.)
        y = []
        for i, t in enumerate(v):
            try:
                gap = i and any(min(t, v[i-1]) < p < max(t, v[i-1]) for p in poles)
                value = None if gap else fit.evaluate(t)
                if settings["free"] and value is not None:
                    value = value-1/t if trace["method"] == "dlog" else -value/t
                y.append(value)
            except (ValueError, RuntimeError):
                y.append(None)
        ax.plot(x, y, color=trace["color"], label=f"$[{m}/{n}]$")
ax.set(xlim=(lo, hi), xlabel=settings["xlabel"], ylabel=settings["ylabel"])
if settings["yrange"]:
    ax.set_ylim(settings["yrange"])
ax.grid(settings["grid"])
if settings["legend"]:
    ax.legend()
plt.show()
`;
}
