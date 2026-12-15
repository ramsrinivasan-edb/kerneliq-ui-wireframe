/*
 * Sample data. Every row here is Illustrative: made up queries and numbers.
 * Keys that match KernelIQ column names are kept exactly, so engineering can map them.
 * rank comes from the data. The UI never ranks.
 */
window.KERNELIQ_SAMPLE = {
  label: "Illustrative",

  /* Rows from the kerneliq_check_settings view. */
  setupCheck: [
    {
      setting: "compute_query_id", failing_level: "error", in_effect: "yes",
      current_value: "auto", requirement: "on or auto",
      fix: "No change needed.", reason: "KernelIQ needs a query id to follow one query over time.",
      pass: true
    },
    {
      setting: "shared_preload_libraries", failing_level: "error", in_effect: "yes",
      current_value: "pg_stat_statements", requirement: "Includes pg_stat_statements",
      fix: "No change needed.", reason: "Statement statistics are the base for every recommendation.",
      pass: true
    },
    {
      setting: "track_io_timing", failing_level: "warning", in_effect: "yes",
      current_value: "off", requirement: "on",
      fix: "ALTER SYSTEM SET track_io_timing = on;  then reload the configuration.",
      reason: "Lets KernelIQ tell slow storage apart from a slow plan.",
      pass: false
    },
    {
      setting: "pg_stat_statements.max", failing_level: "warning", in_effect: "no, restart pending",
      current_value: "1000", requirement: "5000 or more",
      fix: "ALTER SYSTEM SET pg_stat_statements.max = 5000;  then restart.",
      reason: "A short list drops queries before KernelIQ can see them.",
      pass: false
    },
    {
      setting: "server_version_num", failing_level: "error", in_effect: "yes",
      requirement: "PG 19 or later, for plan pinning only",
      byEdition: {
        "18": { current_value: "180002", pass: false, fix: "Plan pinning needs PG 19. Advisory items still work on PG 18.", reason: "Pin and unpin use a feature that first ships in PG 19." },
        "19": { current_value: "190000", pass: true, fix: "No change needed.", reason: "Pin and unpin use a feature that first ships in PG 19." }
      }
    }
  ],

  /*
   * Recommendations and their history.
   * state: open, dismissed, applied
   * area: indexes, configuration, plans
   * edition: "any" or "19"
   */
  items: [
    {
      id: "idx-1", area: "indexes", edition: "any", rank: 1, state: "open",
      what: "Create an index on orders (customer_id, created_at).",
      why: "Nine of your busiest queries read this table in full.",
      gain: "About 62% lower query cost",
      fields: {
        create_index_statement: "CREATE INDEX ON orders (customer_id, created_at);",
        estimated_size_in_bytes: 48234496,
        estimated_pct_cost_reduction: 62,
        total_cost: 18420.5
      },
      evidence: {
        plans: "Sequential scan on orders, cost 18420.5, against an index scan on the new index, cost 7000.8.",
        tested: "The index was tested through the planner. It was not built.",
        cost: "Estimated size 46 MB. Estimated cost reduction 62%."
      }
    },
    {
      id: "plan-1", area: "plans", edition: "19", rank: 2, state: "open",
      what: "Pin the earlier plan for query 4021733058420117.",
      why: "The plan changed and the query is now 38% slower.",
      gain: "Back to its earlier speed, about 38% faster",
      fields: {
        queryid: "4021733058420117",
        planid: "7730218845102",
        perf_drop_pct: 38,
        plan_execution_status: "REGRESSED",
        tuner_may_override: "false"
      },
      pinNote: true,
      evidence: {
        plans: "Earlier plan: index scan, mean 12 ms. Current plan: sequential scan, mean 19 ms.",
        tested: "The earlier plan is still known to the planner.",
        cost: "Slowdown seen: 38%."
      }
    },
    {
      id: "cfg-1", area: "configuration", edition: "any", rank: 3, state: "open",
      what: "Raise work_mem from 4MB to 16MB.",
      why: "Sorts in five busy queries spill to disk.",
      gain: "About 21% faster for those queries",
      fields: {
        kerneliq_work_mem_recommendations: "view",
        tuner_may_override: "true"
      },
      view: "kerneliq_work_mem_recommendations",
      workMemWarning: true,
      evidence: {
        plans: "Current plans sort on disk. With 16MB the same sorts fit in memory.",
        tested: "Tested on a copy of the plan, not on live traffic.",
        cost: "Estimated gain 21%."
      }
    },
    {
      id: "idx-2", area: "indexes", edition: "any", rank: 4, state: "open",
      what: "Create an index on invoices (status, due_date).",
      why: "A daily report scans every invoice to find the open ones.",
      gain: "About 31% lower query cost",
      fields: {
        create_index_statement: "CREATE INDEX ON invoices (status, due_date);",
        estimated_size_in_bytes: 19922944,
        estimated_pct_cost_reduction: 31,
        total_cost: 9210.4
      },
      evidence: {
        plans: "Sequential scan on invoices, cost 9210.4, against a bitmap scan on the new index, cost 6355.2.",
        tested: "The index was tested through the planner. It was not built.",
        cost: "Estimated size 19 MB. Estimated cost reduction 31%."
      }
    },
    {
      id: "cfg-2", area: "configuration", edition: "any", rank: 5, state: "open",
      what: "Raise effective_cache_size from 4GB to 12GB.",
      why: "The planner underestimates how much data the cache holds.",
      gain: "Better plan choices for large reads",
      fields: {
        kerneliq_config_recommendations: "view",
        tuner_may_override: "false"
      },
      view: "kerneliq_config_recommendations",
      evidence: {
        plans: "Two queries choose a sequential scan that an index scan would beat.",
        tested: "Tested on a copy of the plan, not on live traffic.",
        cost: "Estimated gain not given for this item."
      }
    },
    {
      id: "plan-2", area: "plans", edition: "19", rank: 6, state: "open",
      what: "Review a pin that no longer matches query 5518204471032.",
      why: "The pinned plan is not the plan the query is using.",
      gain: "Keeps the query at a steady speed",
      fields: {
        queryid: "5518204471032",
        planid: "3306194420018",
        pin_status: "PIN DRIFTED",
        pinned_by: "app_admin",
        pinned_at: "2027-01-28 09:14",
        tuner_may_override: "false"
      },
      pinNote: true,
      evidence: {
        plans: "Pinned plan: nested loop. Plan in use: hash join.",
        tested: "Both plans are known to the planner.",
        cost: "No slowdown seen yet."
      }
    },

    /* Dismissed */
    {
      id: "idx-3", area: "indexes", edition: "any", rank: 7, state: "dismissed",
      what: "Create an index on order_items (product_id).",
      why: "A catalogue page reads this table in full.",
      gain: "About 29% lower query cost",
      gainAtDismissal: "About 14% lower query cost",
      relevantAgain: "Changed since you dismissed: projected gain grew.",
      fields: {
        create_index_statement: "CREATE INDEX ON order_items (product_id);",
        estimated_size_in_bytes: 31457280,
        estimated_pct_cost_reduction: 29,
        total_cost: 12044.9
      },
      evidence: {
        plans: "Sequential scan on order_items, cost 12044.9, against an index scan on the new index, cost 8552.1.",
        tested: "The index was tested through the planner. It was not built.",
        cost: "Estimated size 30 MB. Estimated cost reduction 29%."
      }
    },
    {
      id: "plan-3", area: "plans", edition: "19", rank: 8, state: "dismissed",
      what: "Pin the earlier plan for query 6620417739051.",
      why: "The plan changed and the query is 9% slower.",
      gain: "About 9% faster",
      fields: {
        queryid: "6620417739051",
        planid: "4412907731640",
        perf_drop_pct: 9,
        plan_execution_status: "REGRESSED",
        tuner_may_override: "false"
      },
      pinNote: true,
      evidence: {
        plans: "Earlier plan: index scan, mean 22 ms. Current plan: bitmap scan, mean 24 ms.",
        tested: "The earlier plan is still known to the planner.",
        cost: "Slowdown seen: 9%."
      }
    },

    /* Applied */
    {
      id: "idx-4", area: "indexes", edition: "any", rank: 9, state: "applied",
      what: "Create an index on shipments (warehouse_id).",
      why: "Dispatch queries read this table in full.",
      gain: "About 44% lower query cost",
      fields: {
        create_index_statement: "CREATE INDEX ON shipments (warehouse_id);",
        estimated_size_in_bytes: 12582912,
        estimated_pct_cost_reduction: 44,
        total_cost: 5120.0
      },
      evidence: {
        plans: "Sequential scan on shipments, cost 5120.0, against an index scan, cost 2867.2.",
        tested: "The index was tested through the planner.",
        cost: "Estimated size 12 MB. Estimated cost reduction 44%."
      }
    },
    {
      id: "cfg-4", area: "configuration", edition: "any", rank: 10, state: "applied",
      what: "Raise maintenance_work_mem from 64MB to 256MB.",
      why: "Index builds and vacuum runs are slower than they need to be.",
      gain: "Faster maintenance runs",
      fields: { kerneliq_config_recommendations: "view", tuner_may_override: "false" },
      view: "kerneliq_config_recommendations",
      evidence: {
        plans: "Maintenance tasks spend most of their time on disk sorts.",
        tested: "Tested on a copy of the plan.",
        cost: "Estimated gain not given for this item."
      }
    },
    {
      id: "plan-4", area: "plans", edition: "19", rank: 11, state: "applied",
      what: "Pin the earlier plan for query 3318840215577.",
      why: "The plan changed and the query was 52% slower.",
      gain: "About 52% faster",
      fields: {
        queryid: "3318840215577",
        planid: "9902317740025",
        perf_drop_pct: 52,
        plan_execution_status: "REGRESSED",
        pin_status: "PIN USED",
        pinned_by: "app_admin",
        pinned_at: "2027-02-18 16:40",
        tuner_may_override: "false"
      },
      pinNote: true,
      evidence: {
        plans: "Earlier plan: index scan, mean 8 ms. Plan in use after the pin: index scan, mean 8 ms.",
        tested: "The pin is in use.",
        cost: "Slowdown seen before the pin: 52%."
      }
    }
  ],

  /* Timeline, newest first. type: applied, dismissed, restored. */
  log: [
    { id: "log-5", date: "2027-02-22 11:02", type: "dismissed", itemId: "plan-3", edition: "19",
      what: "Dismissed: pin the earlier plan for query 6620417739051.",
      why: "The slowdown is small and the query runs rarely.", who: "DBA role" },
    { id: "log-4", date: "2027-02-21 15:31", type: "dismissed", itemId: "idx-3", edition: "any",
      what: "Dismissed: create an index on order_items (product_id).",
      why: "The gain was only about 14% at the time.", who: "DBA role" },
    { id: "log-3", date: "2027-02-20 10:12", type: "applied", itemId: "cfg-4", edition: "any",
      what: "Raised maintenance_work_mem from 64MB to 256MB.",
      why: "Index builds and vacuum runs were slower than they need to be.", who: "DBA role" },
    { id: "log-2", date: "2027-02-18 16:40", type: "applied", itemId: "plan-4", edition: "19",
      what: "Pinned the earlier plan for query 3318840215577.",
      why: "The plan changed and the query was 52% slower.", who: "DBA role" },
    { id: "log-1", date: "2027-02-17 09:05", type: "applied", itemId: "idx-4", edition: "any",
      what: "Created an index on shipments (warehouse_id).",
      why: "Dispatch queries were reading the table in full.", who: "DBA role" }
  ],

  /* Autonomy. level 0 to 3: Observed L0, Advisory L1, Supervised L2, Within policy L3. */
  autonomy: {
    levels: [
      { key: 0, name: "Observed", short: "L0", dial: "Observe", active: true },
      { key: 1, name: "Advisory", short: "L1", dial: "Advise", active: true },
      { key: 2, name: "Supervised", short: "L2", dial: "Act with approval", active: false, planned: "Planned. Phase 2, Q2 to Q4 2027." },
      { key: 3, name: "Within policy", short: "L3", dial: "Act within policy", active: false, planned: "Planned. Phase 3, 2028, Proposal." }
    ],
    areas: [
      { key: "indexes", name: "Indexes", module: "Advisory", level: 1 },
      { key: "configuration", name: "Configuration", module: "Tuning", level: 0, defaultNote: "Observe by default, because autotune is off by default." },
      { key: "plans", name: "Plans", module: "Pin Plans", level: 1 }
    ],
    indicators: [
      { name: "Advice accepted", value: "71%", detail: "Recommendations approved without change, last 30 days.", phase: 1 },
      { name: "Workload covered", value: "64%", detail: "Busiest statements with a stable plan or a reviewed recommendation.", phase: 1, toConfirm: "The definition of covered is To confirm." },
      { name: "Prediction accuracy", detail: "Projected gain against actual gain for applied changes.", phase: 2 },
      { name: "Safety record", detail: "Reverts and circuit breaker trips in the last 30 days, and days since the last one.", phase: 2 }
    ]
  }
};
