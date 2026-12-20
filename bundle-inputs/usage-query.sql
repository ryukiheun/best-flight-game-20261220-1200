-- Token usage for the Muse app sessions that built this entry, copied
-- from muse.db (agent.agent_message_token_usage JOIN agent.agents).
-- Agent ids: build 36e335d7-ad5a-4810-83c2-d7456a57027f,
-- review 4c6e566c-6652-4b5d-8d90-34113faf026f,
-- fix 9b698b3d-52a9-4d99-9087-e53d66f79ee6.
SELECT u.agent_id AS agent_id, u.message_id AS message_id, u.created_at AS created_at, u.input_tokens AS input_tokens, u.output_tokens AS output_tokens, a.model AS model FROM agent.agent_message_token_usage u JOIN agent.agents a ON a.agent_id = u.agent_id WHERE u.agent_id IN ('36e335d7-ad5a-4810-83c2-d7456a57027f','4c6e566c-6652-4b5d-8d90-34113faf026f','9b698b3d-52a9-4d99-9087-e53d66f79ee6') ORDER BY u.created_at DESC LIMIT 500
