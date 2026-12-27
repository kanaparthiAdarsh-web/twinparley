# Backend

## API and server design
When: api design | backend api | rest api | server endpoint | backend website
Use: addyosmani/agent-skills/api-and-interface-design, wshobson/agents/nodejs-backend-patterns

## Postgres
When: postgres | sql query slow | database index | database query | supabase database
Use: supabase/agent-skills/supabase-postgres-best-practices
Not: provider setup. Search for the provider's own skill.

## Database changes
When: database migration | schema change | migrate table
Use: wshobson/agents/database-migration

## Redis and caching
When: redis | redis cache | cache key | cache invalidation
Use: redis/agent-skills/redis-core
Not: locking Redis down. Use Redis security.

## Rate limits
When: rate limit | rate limiting | too many requests
Use: upstash/skills/upstash-ratelimit-js

## Keys and secrets
When: api key | secret management | env file | store password | leaked key
Use: wshobson/agents/secrets-management, github/awesome-copilot/secret-scanning
Not: reading or printing the real keys.

## Server speed
When: server performance | backend speed | slow api | memory leak
Use: addyosmani/agent-skills/performance-optimization
