import { defineTool } from '@lovable.dev/mcp-js';
import { z } from 'zod';
import { runPastPreview } from '../past';
export default defineTool({name:'reprice_preview',title:'Preview a job on today’s rates',description:'Read-only then and now comparison for a locked version on whichever master rate card is published now. Corrected Hub math carries forward; quantities and parameters stay unchanged. Lists missing or archived items, items needing a price and retained hand-entered rates.',inputSchema:{workbook_id:z.string()},annotations:{readOnlyHint:true},handler:({workbook_id},ctx)=>runPastPreview(ctx,workbook_id)});
