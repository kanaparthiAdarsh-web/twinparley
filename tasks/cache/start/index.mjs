export class Cache {
  #items = new Map()

  constructor(max, ttl, now = Date.now) {
    this.max = max
    this.ttl = ttl
    this.now = now
  }

  set(key, value) {
    if (this.#items.size >= this.max) {
      this.#items.delete(this.#items.keys().next().value)
    }
    this.#items.set(key, { value, time: this.now() })
    return this
  }

  get(key) {
    const item = this.#items.get(key)
    if (!item) return undefined
    if (this.now() - item.time > this.ttl) {
      this.#items.delete(key)
      return undefined
    }
    this.set(key, item.value)
    return item.value
  }

  has(key) {
    return this.get(key) !== undefined
  }

  get size() {
    return this.#items.size
  }
}
