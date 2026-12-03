import { SafeguardTransparencyService } from './safeguard-transparency.service';
import * as loader from '../../../common/tenant/tenant-config.loader';

function make(pending: { puid: string; payload: object; attempts: number }[]) {
  const query = jest.fn(async (sql: string) => {
    if (sql.startsWith('SELECT puid, payload, attempts')) return pending;
    return [];
  });
  const lock = {
    runOnce: jest.fn(async (_k: string, _t: number, fn: () => Promise<void>) =>
      fn(),
    ),
  };
  const service = new SafeguardTransparencyService(
    { query } as any,
    lock as any,
  );
  const calls = (needle: string) =>
    query.mock.calls.filter(([s]) => s.includes(needle)) as unknown as [
      string,
      unknown[],
    ][];
  return { service, query, lock, calls };
}

const respond = (...rs: { status: number; body?: unknown }[]) => {
  const fetchMock = jest.fn();
  for (const r of rs)
    fetchMock.mockResolvedValueOnce({
      status: r.status,
      json: async () => r.body ?? {},
    });
  global.fetch = fetchMock as any;
  return fetchMock;
};

describe('SafeguardTransparencyService', () => {
  beforeEach(() => {
    process.env.DSA_TRANSPARENCY_TOKEN = 'X|tok';
    delete process.env.DSA_TRANSPARENCY_URL;
  });
  afterAll(() => {
    delete process.env.DSA_TRANSPARENCY_TOKEN;
  });

  it('aus: kein Lauf ohne transparencyDb oder ohne Token', async () => {
    jest
      .spyOn(loader, 'loadTenantConfig')
      .mockReturnValue({ safeguard: { transparencyDb: false } } as any);
    const m = make([]);
    await m.service.tick();
    expect(m.lock.runOnce).not.toHaveBeenCalled();
    jest
      .spyOn(loader, 'loadTenantConfig')
      .mockReturnValue({
        safeguard: { transparencyDb: true, territorialScope: ['DE'] },
      } as any);
    delete process.env.DSA_TRANSPARENCY_TOKEN;
    await m.service.tick();
    expect(m.lock.runOnce).not.toHaveBeenCalled();
  });

  it('201: gesendet mit uuid; Duplikat: als gesendet; 422: abgelehnt ohne Wiederholung', async () => {
    const f = respond(
      { status: 201, body: { uuid: 'u-1' } },
      {
        status: 422,
        body: { errors: { puid: ['not unique'] }, existing: { uuid: 'u-old' } },
      },
      { status: 422, body: { errors: { category: ['invalid'] } } },
    );
    const m = make([
      { puid: 'case-a', payload: { puid: 'case-a' }, attempts: 0 },
      { puid: 'case-b', payload: {}, attempts: 0 },
      { puid: 'case-c', payload: {}, attempts: 0 },
    ]);
    expect(await m.service.send()).toEqual({ sent: 2, failed: 1, retry: 0 });
    expect(f.mock.calls[0][0]).toBe(
      'https://transparency.dsa.ec.europa.eu/api/v1/statement',
    );
    expect(f.mock.calls[0][1].headers.Authorization).toBe('Bearer X|tok');
    const marks = m
      .calls('UPDATE dsa_statements SET status = $2')
      .map(([, p]) => p);
    expect(marks[0]).toEqual(['case-a', 'sent', null, 'u-1']);
    expect(marks[1]).toEqual(['case-b', 'sent', null, 'u-old']);
    expect(marks[2][1]).toBe('failed');
    expect(marks[2][2]).toContain('category');
  });

  it('5xx/401: spaeter erneut, Rest des Laufs ausgelassen', async () => {
    const f = respond({ status: 503, body: { message: 'down' } });
    const m = make([
      { puid: 'case-a', payload: {}, attempts: 2 },
      { puid: 'case-b', payload: {}, attempts: 0 },
    ]);
    expect(await m.service.send()).toEqual({ sent: 0, failed: 0, retry: 1 });
    expect(f).toHaveBeenCalledTimes(1);
    expect(m.calls('SET attempts = $2')[0][1]).toEqual([
      'case-a',
      3,
      'HTTP 503: down',
      10,
    ]);
  });

  it('Sandbox-URL aus der Umgebung', async () => {
    process.env.DSA_TRANSPARENCY_URL = 'https://sandbox.example/api/v1/';
    const f = respond({ status: 201, body: { uuid: 'u' } });
    await make([{ puid: 'case-a', payload: {}, attempts: 0 }]).service.send();
    expect(f.mock.calls[0][0]).toBe('https://sandbox.example/api/v1/statement');
  });
});
