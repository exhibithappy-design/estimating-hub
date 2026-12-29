import { defineTool } from '@lovable.dev/mcp-js';
import { z } from 'zod';
import { runPastList } from '../past';
export default defineTool({name:'list_past_jobs',title:'List past jobs',description:'Find imported past jobs by client or job number, with locked revision ids and outcomes. Only an exact imported revision is a duplicate.',inputSchema:{client:z.string().optional(),job_number:z.string().optional()},annotations:{readOnlyHint:true},handler:({client,job_number},ctx)=>runPastList(ctx,client,job_number)});
