import { describe, expect, it, vi } from 'vitest';
import type { V25Engine } from '../lib/v25';
vi.mock('../integrations/supabase/client',()=>({supabase:{}}));
import { PAST_FILE_ACCESS_ERROR, pastFileError, readBrowserPastRow } from '../legacy/past-jobs';
describe('past workbook file access',()=>{
  it('blocks an unreadable local file, leaves it unticked and explains how to open its local copy',async()=>{
    const error=new Error('The requested file could not be read');error.name='NotReadableError';
    const file={name:'OneDrive.xlsx',arrayBuffer:async()=>{throw error;}} as unknown as File;
    const row=await readBrowserPastRow(file,{} as V25Engine);
    expect(row.error).toBe(PAST_FILE_ACCESS_ERROR);expect(row.selected).toBe(false);expect('report' in row).toBe(false);
  });
  it('gives the same guidance for a permission refusal without hiding other parsing reasons',()=>{
    expect(pastFileError(new Error('Permission denied'))).toBe(PAST_FILE_ACCESS_ERROR);
    expect(pastFileError(new Error('Missing Main worksheet'))).toBe('Missing Main worksheet');
  });
});