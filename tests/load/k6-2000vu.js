import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'https://lenterabelajar.bahtiarlabs.tech';

const loginPageDuration = new Trend('login_page_duration', true);
const authApiDuration = new Trend('auth_api_duration', true);
const rootRedirectDuration = new Trend('root_redirect_duration', true);

const status2xx = new Counter('status_2xx');
const status3xx = new Counter('status_3xx');
const status4xx = new Counter('status_4xx');
const status429 = new Counter('status_429');
const status5xx = new Counter('status_5xx');
const statusCf52x = new Counter('status_cf_52x');
const netErrors = new Counter('net_errors');

export const options = {
  stages: [
    { duration: '15s', target: 100 },
    { duration: '20s', target: 500 },
    { duration: '25s', target: 1000 },
    { duration: '30s', target: 2000 },
    { duration: '30s', target: 2000 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
    login_page_duration: ['p(95)<2500'],
    auth_api_duration: ['p(95)<1000'],
  },
  discardResponseBodies: true,
  noConnectionReuse: false,
  userAgent: 'LenteraBelajar-k6-LoadTest/1.0',
};

function recordStatus(res) {
  if (!res || res.status === 0) {
    netErrors.add(1);
    return;
  }
  if (res.status >= 200 && res.status < 300) status2xx.add(1);
  else if (res.status >= 300 && res.status < 400) status3xx.add(1);
  else if (res.status === 429) status429.add(1);
  else if (res.status >= 400 && res.status < 500) status4xx.add(1);
  else if (res.status >= 520 && res.status <= 529) {
    statusCf52x.add(1);
    status5xx.add(1);
  } else if (res.status >= 500) status5xx.add(1);
}

export default function () {
  const params = {
    timeout: '15s',
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Encoding': 'gzip, deflate, br',
    },
  };

  group('01_login_page', () => {
    const locale = __VU % 5 === 0 ? 'en' : 'id';
    const res = http.get(`${BASE_URL}/${locale}/login`, {
      ...params,
      tags: { endpoint: 'login_page' },
    });
    recordStatus(res);
    loginPageDuration.add(res.timings.duration);
    check(res, {
      'login page 200': (r) => r.status === 200,
    });
  });

  sleep(0.5 + Math.random() * 1.0);

  group('02_auth_csrf_and_session', () => {
    const apiParams = {
      timeout: '15s',
      headers: { Accept: 'application/json' },
      tags: { endpoint: 'auth_csrf' },
    };
    const csrfRes = http.get(`${BASE_URL}/api/auth/csrf`, apiParams);
    recordStatus(csrfRes);
    authApiDuration.add(csrfRes.timings.duration);
    check(csrfRes, {
      'csrf 200': (r) => r.status === 200,
    });

    const sessionRes = http.get(`${BASE_URL}/api/auth/session`, {
      ...apiParams,
      tags: { endpoint: 'auth_session' },
    });
    recordStatus(sessionRes);
    authApiDuration.add(sessionRes.timings.duration);
    check(sessionRes, {
      'session 200': (r) => r.status === 200,
    });
  });

  sleep(0.5 + Math.random() * 1.0);

  group('03_root_proxy_redirect', () => {
    const res = http.get(`${BASE_URL}/`, {
      ...params,
      redirects: 0,
      tags: { endpoint: 'root_redirect' },
    });
    recordStatus(res);
    rootRedirectDuration.add(res.timings.duration);
    check(res, {
      'root redirects 307/308/302': (r) => r.status === 307 || r.status === 308 || r.status === 302,
    });
  });

  sleep(1.0 + Math.random() * 1.5);
}
