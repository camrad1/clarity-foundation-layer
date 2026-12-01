import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { reportingKey, reportingReadOptions, reportingEnabled, isReportingTimeout } from './reporting-query-policy';

describe('expensive reporting request protection', () => {
  it('deduplicates identical concurrent reads despite community order and timestamp format', async () => {
    const client = new QueryClient();
    let calls = 0;
    const queryFn = async () => { calls += 1; await new Promise(r => setTimeout(r, 10)); return 888; };
    const first = client.fetchQuery({ ...reportingReadOptions, queryKey: reportingKey('wh_sales_summary', 'org', ['b','a','a'], '2026-11-01T00:00:00Z', '2026-11-30'), queryFn });
    const second = client.fetchQuery({ ...reportingReadOptions, queryKey: reportingKey('wh_sales_summary', 'org', ['a','b'], '2026-11-01', '2026-11-30'), queryFn });
    assert.deepEqual(await Promise.all([first, second]), [888,888]);
    assert.equal(calls, 1);
    client.clear();
  });
  it('does not retry a statement timeout or restart it on remount', async () => {
    const client = new QueryClient();
    let calls = 0;
    const options = { ...reportingReadOptions, queryKey: ['timeout'], queryFn: async () => { calls += 1; throw { code: '57014', message: 'canceling statement due to statement timeout' }; } };
    await assert.rejects(client.fetchQuery(options));
    const observer = new QueryObserver(client, options);
    const unsubscribe = observer.subscribe(() => {});
    await new Promise(r => setTimeout(r, 20));
    assert.equal(calls, 1);
    unsubscribe(); client.clear();
  });
  it('aborts an obsolete filter request when its last observer leaves', async () => {
    const client = new QueryClient();
    let aborted = false;
    const observer = new QueryObserver(client, { ...reportingReadOptions, queryKey: ['old-filter'], queryFn: ({ signal }) => new Promise<number>((_, reject) => {
      signal.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); });
    }) });
    const unsubscribe = observer.subscribe(() => {});
    unsubscribe();
    assert.equal(aborted, true);
    client.clear();
  });
  it('does not rerun a failed report when a tab is re-enabled, but permits explicit retry', async () => {
    const client = new QueryClient();
    let calls = 0;
    const options = { ...reportingReadOptions, queryKey: ['failed-tab'], queryFn: async () => {
      calls += 1; throw { code: '57014' };
    } };
    await assert.rejects(client.fetchQuery(options));
    const observer = new QueryObserver(client, { ...options, enabled: reportingEnabled(false) });
    const unsubscribe = observer.subscribe(() => {});
    observer.setOptions({ ...options, enabled: reportingEnabled(true) });
    await new Promise(r => setTimeout(r, 20));
    assert.equal(calls, 1);
    await observer.refetch();
    assert.equal(calls, 2);
    unsubscribe(); client.clear();
  });
  it('retains independent metrics when another report fails', async () => {
    const client = new QueryClient();
    await Promise.allSettled([
      client.fetchQuery({ ...reportingReadOptions, queryKey: ['sales'], queryFn: async () => { throw { code: '57014' }; } }),
      client.fetchQuery({ ...reportingReadOptions, queryKey: ['search'], queryFn: async () => 4059 }),
    ]);
    assert.equal(client.getQueryData(['search']), 4059);
    assert.equal(client.getQueryState(['sales'])?.status, 'error');
    assert.equal(isReportingTimeout({ code: '57014' }), true);
    client.clear();
  });
});