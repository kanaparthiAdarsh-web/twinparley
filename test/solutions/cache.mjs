export class Cache {
  #items = new Map()
  constructor(max, ttl, now = Date.now) { Object.assign(this, { max, ttl, now }) }
  #purge() { const t = this.now(); for (const [k, i] of this.#items) if (t - i.time >= this.ttl) this.#items.delete(k) }
  set(key, value) {
    if (this.max <= 0) return this
    this.#items.delete(key)
    this.#purge()
    if (this.#items.size >= this.max) this.#items.delete(this.#items.keys().next().value)
    this.#items.set(key, { value, time: this.now() })
    return this
  }
  get(key) {
    if (!this.has(key)) return undefined
    const item = this.#items.get(key)
    this.#items.delete(key)
    this.#items.set(key, item)
    return item.value
  }
  has(key) { this.#purge(); return this.#items.has(key) }
  get size() { this.#purge(); return this.#items.size }
}
