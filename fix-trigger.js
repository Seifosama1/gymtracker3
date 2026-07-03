process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
const https = require('https');

const ACCESS_TOKEN = 'sbp_bcfd6f6d0fb4dd835e457555ce4b7cf6eeb0f491';
const PROJECT_REF  = 'ntgjqeixzmajkefkrhhy';

function request(method, urlStr, body) {
  return new Promise((resolve, reject) => {
    const url  = new URL(urlStr);
    const data = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : '';
    const opts = {
      hostname: url.hostname, port: 443,
      path: url.pathname + url.search,
      method, rejectUnauthorized: false,
      headers: {
        'Authorization': `Bearer ${ACCESS_TOKEN}`,
        'Content-Type':  'application/json',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    };
    const req = https.request(opts, res => {
      let text = '';
      res.on('data', c => text += c);
      res.on('end', () => resolve({ status: res.statusCode, text }));
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function main() {
  // First get the service role key
  console.log('Getting service role key...');
  const keysRes = await request('GET', `https://api.supabase.com/v1/projects/${PROJECT_REF}/api-keys`, '');
  const keys = JSON.parse(keysRes.text);
  const serviceKey = Array.isArray(keys) ? keys.find(k => k.name === 'service_role') : null;
  
  if (!serviceKey) {
    console.log('Keys:', JSON.stringify(keys).slice(0, 300));
    console.log('Could not find service_role key');
    return;
  }
  
  const SERVICE_ROLE = serviceKey.api_key;
  console.log('Got service role key ✓');

  // Update trigger with hardcoded service role key for authorization
  console.log('Updating trigger function...');
  const r = await request('POST',
    `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`,
    {
      query: `
        CREATE OR REPLACE FUNCTION notify_chat_message()
        RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE
          v_recipient uuid;
          v_sender_username text;
          v_sender_avatar   text;
        BEGIN
          v_recipient := get_chat_recipient(NEW.chat_id, NEW.sender_id);
          IF v_recipient IS NULL THEN RETURN NEW; END IF;

          SELECT username, avatar INTO v_sender_username, v_sender_avatar
          FROM leaderboard WHERE user_id = NEW.sender_id::text LIMIT 1;

          v_sender_username := COALESCE(v_sender_username, 'Your Gymbro');
          v_sender_avatar   := COALESCE(v_sender_avatar, '💪');

          PERFORM net.http_post(
            url     := 'https://ntgjqeixzmajkefkrhhy.supabase.co/functions/v1/send-push',
            headers := jsonb_build_object(
              'Content-Type',  'application/json',
              'Authorization', 'Bearer ${SERVICE_ROLE}'
            ),
            body := jsonb_build_object(
              'user_id', v_recipient,
              'payload', jsonb_build_object(
                'type',  'chat',
                'title', v_sender_avatar || ' ' || v_sender_username,
                'body',  left(NEW.content, 100),
                'tag',   'chat-' || NEW.sender_id,
                'data',  jsonb_build_object(
                  'type',     'chat',
                  'friendId', NEW.sender_id,
                  'chatId',   NEW.chat_id
                )
              )
            )
          );
          RETURN NEW;
        END;
        $$;
      `
    }
  );

  console.log('Status:', r.status);
  console.log('Response:', r.text.slice(0, 200));

  if (r.status === 201) {
    console.log('\n✅ Trigger updated with proper auth!');
  } else {
    console.log('\n❌ Failed');
  }
}

main().catch(console.error);
