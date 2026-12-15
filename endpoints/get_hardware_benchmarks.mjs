// AA-AgentPerf datacenter data. The page ships three separate datasets in its RSC
// flight: the chart runs (`agentPerf`), the SLO capacity searches, and two rental
// price tables. The site publishes no chip memory, bandwidth or TDP specs.
import { cached, getPage, flight, embedded, ToolError } from '../lib/aa.mjs';

const readPage = () => cached('hardware-datacenter', async () => {
  const { text } = await getPage('/hardware-inference-stack/datacenter');
  const f = flight(text);
  const perf = embedded(f, 'agentPerf');
  if (!perf?.points?.length) throw new ToolError('upstream_invalid', 'datacenter page has no AgentPerf runs');
  // `"models":[{` is the props' model list; the nav labels use `"models":"…"`
  // and the chart uses `"models":{slug:…}`, so this anchor is unambiguous.
  const modelsAt = f.lastIndexOf('"models":[{');
  return {
    perf,
    models: (modelsAt < 0 ? null : embedded(f.slice(modelsAt), 'models')) ?? [],
    capacitySearches: embedded(f, 'capacitySearches') ?? [],
    chipRentalPrices: embedded(f, 'chipRentalPrices') ?? [],
    gpuRentalPrices: embedded(f, 'gpuRentalPrices') ?? [],
  };
});

const creator = (c) => (c ? {
  id: c.id ?? null,
  name: c.name ?? null,
  slug: c.slug ?? null,
  logo: c.logo ?? null,
  color: c.color ?? null,
} : null);

const model = (m) => (m ? {
  id: m.id ?? null,
  name: m.name ?? null,
  short_name: m.shortName ?? null,
  slug: m.slug ?? null,
  creator: creator(m.creator),
} : null);

// Runs carry no model column. Each model's chart series lists the run indices
// (frontier + nearby) that belong to it; across the published views those indices
// cover every point exactly once with no conflicts, which is the model join.
const runsByModel = (perf) => {
  const owner = new Map();
  for (const [slug, series] of Object.entries(perf.models ?? {})) {
    for (const row of series ?? []) {
      for (const view of Object.values(row.views ?? {})) {
        for (const i of view.frontier ?? []) owner.set(i, slug);
        for (const [i] of view.nearby ?? []) owner.set(i, slug);
      }
    }
  }
  return owner;
};

const topologies = (list) => (Array.isArray(list) ? list.map((t) => ({
  scope: t.scope ?? null,
  label: t.label ?? null,
  value: t.value ?? null,
  short: t.short ?? null,
  kind: t.kind ?? null,
})) : []);

const chips = (perf, capacitySearches, chipRentalPrices, gpuRentalPrices) => {
  const byId = new Map();
  for (const point of perf.points) {
    const sys = perf.systems?.[point.systemId];
    if (!sys?.chipId || byId.has(sys.chipId)) continue;
    byId.set(sys.chipId, {
      id: sys.chipId,
      name: null,
      short_name: sys.chipShortName ?? null,
      creator: { name: sys.chipCreatorName ?? null, logo: null, color: sys.chipCreatorColor ?? null },
      rental_prices: [],
      market_prices: [],
    });
  }
  // Capacity searches are the only place the page names a chip in full.
  for (const s of capacitySearches) {
    const chip = byId.get(s.chipId);
    if (!chip) continue;
    chip.name = s.chipName ?? chip.name;
    chip.creator.logo = s.chipCreatorLogo ?? chip.creator.logo;
    chip.creator.color = s.chipCreatorColor ?? chip.creator.color;
  }
  for (const r of chipRentalPrices) {
    const chip = byId.get(r.chip?.id);
    if (!chip) continue;
    chip.rental_prices.push({
      provider: r.provider ? { id: r.provider.id, name: r.provider.name, logo: r.provider.logo } : null,
      price_per_gpu_hour: r.pricePerGpuPerHour ?? null,
      one_year_committed_price_per_gpu_hour: r.oneYearCommittedPricePerGpuPerHour ?? null,
    });
  }
  for (const r of gpuRentalPrices) {
    const chip = byId.get(r.chipId);
    if (!chip) continue;
    chip.market_prices.push({
      tier: r.tier ?? null,
      price_per_gpu_hour: r.usdPerGpuHour ?? null,
      source: r.source ?? null,
      as_of: r.asOf ?? null,
    });
  }
  return [...byId.values()];
};

const systemBenchmark = (point, index, perf, models, owner, chipsById) => {
  const spec = perf.configs?.[point.configId]?.spec ?? {};
  const sys = perf.systems?.[point.systemId] ?? null;
  const chip = sys ? chipsById.get(sys.chipId) ?? null : null;
  return {
    system: {
      id: point.systemId,
      short_name: null, // the page publishes system names only for capacity searches
      number_of_chips: sys?.numberOfChips ?? null,
      chip: chip ? { id: chip.id, name: chip.name, short_name: chip.short_name } : null,
    },
    config_id: point.configId,
    model: model(models.find((m) => m.slug === owner.get(index))),
    served_model: spec.servedModel ?? null,
    concurrency: point.concurrency ?? null,
    run_date: point.runDate ?? null,
    server_throughput_tokens_per_s: point.serverThroughput ?? null,
    output_speed_tokens_per_s: point.outputSpeedByPercentile ?? null,
    ttft_seconds: { p50: null, p95: point.ttftP95 ?? null },
    end_to_end_speed_tokens_per_s: null,
    power: { avg_total_w: point.powerAvgTotalW ?? null, gpu_count: point.powerGpuCount ?? null },
    precision: spec.precision ?? null,
    parallelism: {
      tensor: spec.tensorParallel ?? null,
      data: spec.dataParallel ?? null,
      expert: spec.expertParallel ?? null,
    },
    disaggregation: spec.disaggregation ?? null,
    execution_topology: topologies(spec.executionTopology),
    inference_framework: {
      name: spec.inferenceEngine ?? null,
      version: spec.inferenceFrameworkVersion ?? null,
    },
  };
};

const capacitySearch = (s) => ({
  id: s.id,
  label: s.label ?? null,
  config_id: s.configId ?? null,
  run_date: s.runDate ?? null,
  date_added_label: s.dateAddedLabel ?? null,
  slo: {
    speed_min: s.sloSpeedMin ?? null,
    ttft_max: s.sloTtftMax ?? null,
    speed_percentile: s.sloSpeedPercentile ?? null,
  },
  max_passing_target: s.maxPassingTarget ?? null,
  first_failing_target: s.firstFailingTarget ?? null,
  converged: s.converged ?? null,
  reason: s.reason ?? null,
  system: {
    name: s.systemName ?? null,
    short_name: s.systemShortName ?? null,
    group_key: s.systemGroupKey ?? null,
    number_of_chips: s.numberOfChips ?? null,
    gpus_used: s.gpusUsed ?? null,
    runtime_power_kw: s.runtimePowerKw ?? null,
    chip: s.chipId ? {
      id: s.chipId,
      name: s.chipName ?? null,
      short_name: s.chipShortName ?? null,
      creator: { logo: s.chipCreatorLogo ?? null, color: s.chipCreatorColor ?? null },
    } : null,
  },
  model: model(s.model),
  inference_framework: {
    name: s.inferenceFrameworkName ?? null,
    version: s.inferenceFrameworkVersion ?? null,
  },
  precision: s.precision ?? null,
  parallelism: {
    tensor: s.tensorParallel ?? null,
    data: s.dataParallel ?? null,
    expert: s.expertParallel ?? null,
  },
  disaggregation: s.disaggregation ?? null,
  execution_topology: topologies(s.executionTopology),
  config_author: { slug: s.configAuthor ?? null, name: s.configAuthorName ?? null },
});

export default {
  id: 'artificial-analysis--~get_hardware_benchmarks',
  name: 'Get hardware benchmarks',
  description:
    'Get datacenter hardware inference benchmark data (AA-AgentPerf). system_benchmarks is one row per benchmark run (a concurrency sweep point): server throughput in tokens/s, output speed percentiles, TTFT p95, power draw, precision, parallelism and execution topology, inference framework name and version, the benchmarked model with creator, and a nested system {id, number_of_chips, chip}. TTFT p50 and end-to-end speed are not published by the site and are null. chips lists every accelerator that ran a benchmark, with cloud rental prices per GPU-hour and market tiers attached; the site no longer publishes chip memory, bandwidth or TDP. capacity_searches lists SLO capacity-search results (max passing concurrency target under a speed/TTFT SLO) per system configuration. Single round trip; no inputs or pagination.',
  category: 'ai',
  tags: ['free', 'no-markup', 'model-benchmarks'],
  input: { type: 'object', additionalProperties: true, properties: {} },
  async run() {
    const { perf, models, capacitySearches, chipRentalPrices, gpuRentalPrices } = await readPage();
    const chipRows = chips(perf, capacitySearches, chipRentalPrices, gpuRentalPrices);
    const chipsById = new Map(chipRows.map((c) => [c.id, c]));
    const owner = runsByModel(perf);
    return {
      system_benchmarks: perf.points.map((point, i) => systemBenchmark(point, i, perf, models, owner, chipsById)),
      chips: chipRows,
      capacity_searches: capacitySearches.map(capacitySearch),
    };
  },
};
