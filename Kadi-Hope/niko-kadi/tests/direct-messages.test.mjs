import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  directChatId,
  mapDirectMessage,
  mapRegisteredPlayer,
  MAX_VOICE_UPLOAD_BYTES,
  searchRegisteredPlayers,
  voiceFileExtension,
} from '../www/js/direct-messages.js';

const me = '11111111-1111-4111-8111-111111111111';
const friend = '22222222-2222-4222-8222-222222222222';
const stranger = '44444444-4444-4444-8444-444444444444';
const message = {
  id: '33333333-3333-4333-8333-333333333333',
  client_id: '55555555-5555-4555-8555-555555555555',
  sender_id: friend,
  recipient_id: me,
  body: 'Hello!',
  created_at: '2026-11-22T00:00:00.000Z',
  read_at: null,
};

test('direct chats have stable ids and remote messages map to the right sender', () => {
  assert.equal(directChatId(friend), `player_${friend}`);
  assert.deepEqual(mapDirectMessage(message, me), {
    id: message.id,
    remoteId: message.id,
    clientId: message.client_id,
    from: 'them',
    text: 'Hello!',
    t: Date.parse(message.created_at),
    status: 'delivered',
    reactions: [],
  });
  assert.equal(mapDirectMessage({ ...message, sender_id: me }, me).from, 'me');
});

test('direct message mapping rejects invalid identities and records', () => {
  assert.throws(() => directChatId('not-a-user-id'), TypeError);
  assert.throws(() => mapDirectMessage(message, stranger), TypeError);
  assert.throws(() => mapDirectMessage({ ...message, created_at: 'invalid' }, me), TypeError);
});

test('direct message mapping retains voice-note path and duration', () => {
  const voice = {
    ...message,
    body: '',
    voice_path: `${friend}/${me}/55555555-5555-4555-8555-555555555555.webm`,
    voice_duration: 12,
  };
  assert.deepEqual(mapDirectMessage(voice, me).voice, {
    path: voice.voice_path,
    dur: 12,
  });
  assert.equal(mapDirectMessage({ ...voice, voice_duration: 1801 }, me).voice.dur, 1801);
  assert.throws(() => mapDirectMessage({ ...voice, voice_duration: 0 }, me), TypeError);
  assert.throws(() => mapDirectMessage({ ...voice, voice_duration: 2_147_483_648 }, me), TypeError);
});

test('voice-note upload limit matches the configured 50 MiB storage cap', () => {
  assert.equal(MAX_VOICE_UPLOAD_BYTES, 50 * 1024 * 1024);
});

test('voice recordings accept common phone-browser audio formats', () => {
  assert.equal(voiceFileExtension('audio/mp4;codecs=mp4a.40.2'), 'm4a');
  assert.equal(voiceFileExtension('audio/webm;codecs=opus'), 'webm');
  assert.equal(voiceFileExtension('audio/ogg;codecs=opus'), 'ogg');
  assert.throws(() => voiceFileExtension('audio/wav'), TypeError);
});

test('registered player mapping includes friendship and incoming request state', () => {
  assert.deepEqual(mapRegisteredPlayer({
    user_id: friend,
    display_name: 'Friend',
    avatar: null,
    relationship: 'incoming',
    request_id: '66666666-6666-4666-8666-666666666666',
  }), {
    userId: friend,
    name: 'Friend',
    avatar: null,
    relationship: 'incoming',
    requestId: '66666666-6666-4666-8666-666666666666',
  });
  assert.throws(() => mapRegisteredPlayer({
    user_id: stranger,
    display_name: 'Player',
    relationship: 'unknown',
  }), TypeError);
});

test('registered player search rejects blank or too-short queries before connecting', async () => {
  await assert.rejects(searchRegisteredPlayers(''), RangeError);
  await assert.rejects(searchRegisteredPlayers(' a '), RangeError);
});
