'use strict';
const fs = require('fs');
const path = require('path');

// Tiny database: the whole dataset is one JSON document.
// - Default: saved to a local file (atomic write: temp file, then rename).
// - If UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set: saved to Upstash Redis
//   (free hosted database) so data survives restarts on hosts without a persistent disk.
class Store {
  constructor(file) {
    this.file = file;
    this.data = { users: {}, sessions: {} };
    this.timer = null;
    this.writing = false;
    this.dirty = false;
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    this.remote = url && token ? { url: url.replace(/\/+$/, ''), token, key: process.env.UPSTASH_KEY || 'velvet-casino-db' } : null;
    // Remote saves are batched every few seconds to stay well inside Upstash's free monthly command limit.
    this.delay = this.remote ? 4000 : 400;
  }

  get mode() { return this.remote ? 'Upstash Redis' : this.file; }

  async redis(cmd) {
    const res = await fetch(this.remote.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.remote.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmd),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) throw new Error(`Upstash error: ${body.error || res.status}`);
    return body.result;
  }

  async init() {
    if (this.remote) {
      const raw = await this.redis(['GET', this.remote.key]);
      if (raw) this.data = JSON.parse(raw);
    } else {
      try {
        this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
    this.data.users = this.data.users || {};
    this.data.sessions = this.data.sessions || {};
  }

  save() {
    this.dirty = true;
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; this.flush().catch((e) => { console.error('Save failed, retrying:', e.message); this.save(); }); }, this.delay);
  }

  async flush() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.writing) { this.save(); return; } // a write is in progress; try again shortly
    if (!this.dirty) return;
    this.dirty = false;
    this.writing = true;
    try {
      const json = JSON.stringify(this.data);
      if (this.remote) {
        await this.redis(['SET', this.remote.key, json]);
      } else {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const tmp = this.file + '.tmp';
        fs.writeFileSync(tmp, json);
        fs.renameSync(tmp, this.file);
      }
    } catch (e) {
      this.dirty = true; // keep the changes and retry on the next save
      throw e;
    } finally {
      this.writing = false;
    }
  }
}

module.exports = Store;
