import { before, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';

const enabled = process.env['REPORTING_LOCAL_TESTS'] === '1';
const org = 'e05827c3-cecc-4a37-8e90-bb309461d81a';
// This suite never reads managed database credentials or writes to Cloud.
function query(sql: string) {
  const result = execFileSync('psql', ['-h', '/tmp/occupancy-pg', '-p', '55439', '-U', 'lovable', '-d', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1'], {
    input: `BEGIN; SET test.org='${org}'; SET test.community='all';
      CREATE TEMP TABLE test_scope AS SELECT id FROM communities WHERE organization_id='${org}' ORDER BY id LIMIT 2;
      INSERT INTO wh_activity_type_mappings(organization_id,activity_type_id,category) VALUES ('${org}','perf-tour','tour');
      INSERT INTO wh_lookups(organization_id,lookup_type,source_id,payload) VALUES ('${org}','activity_result','perf-ok','{"successful":true}');
      INSERT INTO wh_prospects(organization_id,community_id,source_id,created_at_source,status,metadata)
        SELECT '${org}',id,'perf-'||id,'2026-11-10','open','{}' FROM test_scope;
      INSERT INTO wh_activities(organization_id,community_id,source_id,prospect_source_id,activity_type_id,result_id,completed_at,completed_local_date,first_completed_of_type)
        SELECT '${org}'::uuid,id,'old-'||id,'perf-'||id,'perf-tour','perf-ok','2025-01-01'::timestamptz,'2025-01-01'::date,true FROM test_scope
        UNION ALL SELECT '${org}'::uuid,id,'new-'||id,'perf-'||id,'perf-tour','perf-ok','2026-11-15'::timestamptz,'2026-11-15'::date,false FROM test_scope;
      INSERT INTO ga4_api_facts(organization_id,date,report,sessions,engaged_sessions,is_partial_day)
        VALUES ('${org}','2026-11-01','daily_totals',74000,70000,false),
               ('${org}','2026-11-29','daily_totals',74078,70000,false);
      INSERT INTO ga4_api_facts(organization_id,date,report,sessions,mapped_community_id,is_partial_day)
        SELECT '${org}','2026-11-01','landing_page',199,min(id::text)::uuid,false FROM test_scope;
      INSERT INTO gsc_api_facts(organization_id,date,grain)
        VALUES ('${org}','2026-11-01','daily_totals'),('${org}','2026-11-29','daily_totals'),
               ('${org}','2026-11-29','query');
      ${sql}; ROLLBACK;`, encoding: 'utf8',
  }).trim();
  return JSON.parse(result.split('\n').at(-1) ?? 'null');
}

describe('staged sales SQL parity on isolated PostgreSQL', { skip: !enabled }, () => {
  before(() => {
    // Minimal Google fixtures and scope stand-in only in the isolated database.
    execFileSync('psql', ['-h', '/tmp/occupancy-pg', '-p', '55439', '-U', 'lovable', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], {
      input: `CREATE TABLE IF NOT EXISTS ga4_api_facts(organization_id uuid,date date,report text,mapped_community_id uuid,
        sessions bigint,active_users bigint,new_users bigint,engaged_sessions bigint,screen_page_views bigint,is_partial_day boolean);
        CREATE TABLE IF NOT EXISTS gsc_api_facts(organization_id uuid,date date,grain text);
        CREATE OR REPLACE FUNCTION public.has_org_wide_scope(_org_id uuid) RETURNS boolean LANGUAGE sql STABLE AS
        $$ SELECT public.has_org_access(_org_id) AND current_setting('test.community',true)='all' $$;`,
    });
    const definitions = [
      ['wh_sales_summary-before.sql', 'wh_sales_summary', 'wh_sales_summary_perf_before'],
      ['wh_sales_summary-candidate.sql', 'wh_sales_summary', 'wh_sales_summary_perf_candidate'],
      ['wh_sales_trend-before.sql', 'wh_sales_trend', 'wh_sales_trend_perf_before'],
      ['wh_sales_trend-candidate.sql', 'wh_sales_trend', 'wh_sales_trend_perf_candidate'],
      ['wh-sales-headlines-candidate.sql', 'wh_sales_headlines', 'wh_sales_headlines'],
      ['ga4_daily_totals-before.sql', 'ga4_daily_totals', 'ga4_daily_totals_perf_before'],
      ['ga4_daily_totals-candidate.sql', 'ga4_daily_totals', 'ga4_daily_totals_perf_candidate'],
      ['gsc_api_coverage-before.sql', 'gsc_api_coverage', 'gsc_api_coverage_perf_before'],
      ['gsc_api_coverage-candidate.sql', 'gsc_api_coverage', 'gsc_api_coverage_perf_candidate'],
    ];
    for (const [file, original, candidate] of definitions) {
      if (!file || !original || !candidate) throw new Error('Invalid local test definition');
      const sql = readFileSync(new URL(`../../../.lovable/reviews/reporting-performance/${file}`, import.meta.url), 'utf8')
        .replaceAll(`public.${original}(`, `public.${candidate}(`);
      execFileSync('psql', ['-h', '/tmp/occupancy-pg', '-p', '55439', '-U', 'lovable', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: sql });
    }
  });
  for (const start of ['2026-11-01', '2026-01-01']) {
    for (const scoped of [false, true]) {
      it(`preserves complete summary and trend for ${start}, ${scoped ? 'one community' : 'portfolio'}`, () => {
        const ids = scoped ? '(SELECT ARRAY[min(id::text)::uuid] FROM test_scope)' : 'NULL::uuid[]';
        const row = query(`SELECT jsonb_build_object(
          'summaryParity', public.wh_sales_summary_perf_before('${org}','${start}','2026-11-30',${ids})-'generatedAt' = public.wh_sales_summary_perf_candidate('${org}','${start}','2026-11-30',${ids})-'generatedAt',
          'trendParity', (SELECT jsonb_agg(t) FROM public.wh_sales_trend_perf_before('${org}','2026-11-30',12,${ids}) t) = (SELECT jsonb_agg(t) FROM public.wh_sales_trend_perf_candidate('${org}','2026-11-30',12,${ids}) t),
          'tours', public.wh_sales_summary_perf_candidate('${org}','${start}','2026-11-30',${ids})->'tours',
          'repeat', public.wh_sales_summary_perf_candidate('${org}','${start}','2026-11-30',${ids})->'reTours',
          'cohortToured', public.wh_sales_summary_perf_candidate('${org}','${start}','2026-11-30',${ids})->'cohort'->'toured')`);
        assert.equal(row.summaryParity, true);
        assert.equal(row.trendParity, true);
        assert.equal(row.tours, scoped ? 1 : 2);
        assert.equal(row.repeat, scoped ? 1 : 2);
        assert.equal(row.cohortToured, scoped ? 1 : 2);
      });
    }
  }
  it('retains full history for cohort tours outside the reporting period', () => {
    const row = query(`DELETE FROM wh_activities WHERE source_id LIKE 'new-%';
      SELECT public.wh_sales_summary_perf_candidate('${org}','2026-11-01','2026-11-30')->'cohort'->'toured'`);
    assert.equal(row, 2);
  });
  it('filters explicit all-community requests to the authorized community', () => {
    const row = query(`SELECT set_config('test.community',(SELECT min(id::text) FROM test_scope),true);
      SELECT public.wh_sales_summary_perf_candidate('${org}','2026-11-01','2026-11-30',(SELECT array_agg(id) FROM test_scope))->'tours'`);
    assert.equal(row, 1);
  });
  it('rejects unauthorized organization access', () => {
    assert.throws(() => query(`SELECT public.wh_sales_summary_perf_candidate('00000000-0000-4000-8000-000000000099','2026-11-01','2026-11-30')`), /Not authorized/);
  });
  it('lightweight headline reader matches the full summary without occupancy calculation', () => {
    const row = query(`WITH full_report AS (SELECT public.wh_sales_summary_perf_before('${org}','2026-11-01','2026-11-30') j), light AS (SELECT public.wh_sales_headlines('${org}','2026-11-01','2026-11-30') j)
      SELECT to_jsonb(bool_and(full_report.j->k = light.j->k)) FROM full_report, light, unnest(ARRAY['inquiries','tours','reTours','deposits','moveIns','moveOuts']) k`);
    assert.equal(row, true);
  });
  it('preserves portfolio GA4 sessions without summing overlapping landing-page grains', () => {
    const row = query(`SELECT jsonb_build_object('sessions',c.sessions,'days',c.days,'same',to_jsonb(b)=to_jsonb(c))
      FROM ga4_daily_totals_perf_before('${org}','2026-01-01','2026-11-30') b,
           ga4_daily_totals_perf_candidate('${org}','2026-01-01','2026-11-30') c`);
    assert.equal(row.sessions, 148078);
    assert.equal(row.days, 2);
    assert.equal(row.same, true);
  });
  it('preserves community-only mapped GA4 access even with an explicit broader selection', () => {
    const row = query(`SELECT set_config('test.community',(SELECT min(id::text) FROM test_scope),true);
      SELECT to_jsonb(c) FROM ga4_daily_totals_perf_candidate('${org}','2026-01-01','2026-11-30',(SELECT array_agg(id) FROM test_scope)) c`);
    assert.equal(row.sessions, 199);
    assert.equal(row.days, 1);
  });
  it('preserves Search Console coverage separately for each grain', () => {
    const row = query(`SELECT jsonb_build_object('same',
      (SELECT jsonb_agg(b ORDER BY grain) FROM gsc_api_coverage_perf_before('${org}') b)=
      (SELECT jsonb_agg(c ORDER BY grain) FROM gsc_api_coverage_perf_candidate('${org}') c),
      'dailyRows',(SELECT row_count FROM gsc_api_coverage_perf_candidate('${org}') WHERE grain='daily_totals'))`);
    assert.equal(row.same, true);
    assert.equal(row.dailyRows, 2);
  });
  it('retains denied-organization gates for both optimized Google readers', () => {
    const row = query(`SELECT jsonb_build_object('ga4',
      (SELECT sessions FROM ga4_daily_totals_perf_candidate('00000000-0000-4000-8000-000000000099','2026-01-01','2026-11-30')),
      'gsc',(SELECT count(*) FROM gsc_api_coverage_perf_candidate('00000000-0000-4000-8000-000000000099')))`);
    assert.equal(row.ga4, 0);
    assert.equal(row.gsc, 0);
  });
});