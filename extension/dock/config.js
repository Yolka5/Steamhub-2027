// The site's own public address and key. Both are already in every visitor's browser on
// steamhub1577.com. What a person may see or change is decided by the database, not by this key.
var CONFIG = {
  SUPABASE: 'https://pzsxenrkaiolqulgxlcr.supabase.co',
  KEY: 'sb_publishable_CLt0Dilp2sxPbIU0pD6zyg_NMgHzpTx',
  CLAUDE: 'https://api.anthropic.com',
  // Claude only changes documents with "copy" in their name. Turn off only after step 5's test:
  // 18 of 20 requests right and Undo working in all 20.
  ONLY_COPIES: true,
  // Yoni, 25 Dec 2026: Claude checks the CAD and doesn't change it. Only names of versions, after a yes.
  // The other half of this switch is CHANGES in supabase/functions/mcp/cad.ts.
  CHANGES: false,
}
