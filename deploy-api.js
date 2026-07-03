// Deploy Edge Function via Supabase Management API
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const fs   = require('fs');
const path = require('path');
const https = require('https');

const ACCESS_TOKEN = 'sbp_bcfd6f6d0fb4dd835e457555ce4b7cf6eeb0f491';
const PROJECT_REF  = 'ntgjqeixzmajkefkrhhy';
const FUNC_NAME    = 'send-push';

const code = fs.readFileSync(
  path.join(__dirname, 'supabase', 'functions', 'send-push', 'index.ts'),
  'utf8'
);

function request(method, urlStr, body) {
  return new Promise((resolve, reject) => {
    const url  = new URL(urlStr);
    const data = JSON.stringify(body);
    const opts = {
      hostname: url.hostname,
      port:     443,
      path:     url.pathname + url.search,
      method,
      rejectUnauthorized: false,
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type':  'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };

    const req = https.request(opts, res => {
      let text = '';
      res.on('data', c => text += c);
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function deploy() {
  console.log('Deploying send-push to Supabase...');

  // Try PATCH (update) first
  let res = await request(
    'PATCH',
    `https://api.supabase.com/v1/projects/${PROJECT_REF}/functions/${FUNC_NAME}`,
    { name: FUNC_NAME, body: code, verify_jwt: false }
  );

  if (res.status === 404) {
    console.log('Not found, creating new function...');
    res = await request(
      'POST',
      `https://api.supabase.com/v1/projects/${PROJECT_REF}/functions`,
      { slug: FUNC_NAME, name: FUNC_NAME, body: code, verify_jwt: false }
    );
  }

  console.log('Status:', res.status);
  console.log('Response:', res.text.slice(0, 500));

  if (res.status >= 200 && res.status < 300) {
    console.log('\n✅ Function deployed!');
    console.log(`URL: https://${PROJECT_REF}.supabase.co/functions/v1/${FUNC_NAME}`);
  } else {
    console.log('\n❌ Deployment failed');
  }
}

deploy().catch(console.error);
