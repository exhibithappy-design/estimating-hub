import { describe, expect, it, vi } from 'vitest';
import type { V25Engine } from '../lib/v25';
vi.mock('../integrations/supabase/client',()=>({supabase:{}}));
import { PAST_FILE_ACCESS_ERROR, PAST_XLSX_TYPE, pastFileError, readBrowserPastRow, capturePastFiles, appendPastFiles, parseBrowserPast } from '../legacy/past-jobs';
import { matchPastEditor } from '../lib/past-import-rules';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { parsePastFile } from '../lib/past-jobs';
import { startEngine } from '../lib/mcp/engine';
describe('past workbook file access',()=>{
  it('retries twice at 1.5 seconds before blocking a locked file, with no retained File',async()=>{
    vi.useFakeTimers();
    const error=new Error('The requested file could not be read');error.name='NotReadableError';
    const read=vi.fn().mockRejectedValue(error);
    const file={name:'OneDrive.xlsx',arrayBuffer:read} as unknown as File;
    const capture=capturePastFiles([file])[0]!;
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1499);expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1500);expect(read).toHaveBeenCalledTimes(3);
    const row=await readBrowserPastRow(capture,{} as V25Engine);
    expect(row.error).toBe(PAST_FILE_ACCESS_ERROR);expect(row.selected).toBe(false);expect('report' in row).toBe(false);
    expect('file' in row).toBe(false);expect('bytes' in row).toBe(false);vi.useRealTimers();
  });
  it('starts every read synchronously and reads a successful file just once',async()=>{
    const a=vi.fn().mockResolvedValue(new Uint8Array([1,2]).buffer),b=vi.fn().mockResolvedValue(new Uint8Array([3]).buffer);
    const captured=capturePastFiles([{name:'a.xlsx',arrayBuffer:a},{name:'b.xlsx',arrayBuffer:b}] as unknown as File[]);
    expect(a).toHaveBeenCalledTimes(1);expect(b).toHaveBeenCalledTimes(1);
    expect(await captured[0]!.ready).toEqual({bytes:new Uint8Array([1,2])});
    expect(await captured[1]!.ready).toEqual({bytes:new Uint8Array([3])});
    expect(Object.keys(captured[0]!)).toEqual(['filename','ready']);
  });
  it('recovers from transient hydration failures without any extra successful reads',async()=>{
    vi.useFakeTimers();const read=vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValue(new Uint8Array([7]).buffer);
    const captured=capturePastFiles([{name:'synced.xlsx',arrayBuffer:read}] as unknown as File[]);
    await vi.advanceTimersByTimeAsync(1500);expect(await captured[0]!.ready).toEqual({bytes:new Uint8Array([7])});
    expect(read).toHaveBeenCalledTimes(2);vi.useRealTimers();
  });
  it('uploads only memory bytes with the original filename and XLSX type',async()=>{
    const form=new FormData();appendPastFiles(form,[{filename:'Original name.xlsx',bytes:new Uint8Array([1,2,3])}]);
    const file=form.get('files') as File;expect(file.name).toBe('Original name.xlsx');expect(file.type).toBe(PAST_XLSX_TYPE);
    const buffer=await new Promise<ArrayBuffer>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result as ArrayBuffer);reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(file);});
    expect(new Uint8Array(buffer)).toEqual(new Uint8Array([1,2,3]));
  });
  it('gives the same guidance for a permission refusal without hiding other parsing reasons',()=>{
    expect(pastFileError(new Error('Permission denied'))).toBe(PAST_FILE_ACCESS_ERROR);
    expect(pastFileError(new Error('Missing Main worksheet'))).toBe('Missing Main worksheet');
  });
});
describe('past estimator suggestion requires confirmation',()=>{
 const team=[{name:'Liz Tran',hub:'liz@exhibithappy.com'},{name:'Naomi Maggio',hub:'naomi@exhibithappy.com'},{name:'Adam Forbes',standby:true}];
 it('matches email first, then full name and the established Elizabeth/Liz alias',()=>{
  expect(matchPastEditor('Elizabeth Tran',team)?.name).toBe('Liz Tran');
  expect(matchPastEditor('Liz Tran',team,'naomi@exhibithappy.com')?.name).toBe('Naomi Maggio');
  expect(matchPastEditor('Naomi Maggio',team)?.name).toBe('Naomi Maggio');
 });
 it('never suggests a standby or unknown person',()=>{expect(matchPastEditor('Adam Forbes',team)).toBeUndefined();expect(matchPastEditor('Unknown Author',team)).toBeUndefined();});
});
const dir=process.env['V25_FIXTURE_DIR'];
const flow=dir&&existsSync(dir)?readdirSync(dir).find(f=>f.startsWith('11334')&&f.endsWith('.xlsx')):undefined;
it.skipIf(!flow)('Flowhub captured bytes, browser parser and unchanged MCP parser return identical Ready $109,140.44 reports',async()=>{
 const bytes=new Uint8Array(readFileSync(`${dir}/${flow}`)),read=vi.fn().mockResolvedValue(bytes.buffer);
 const engine=await startEngine('2026-12-29',{});
 const capture=capturePastFiles([{name:flow!,arrayBuffer:read}] as unknown as File[])[0]!;
 const row=await readBrowserPastRow(capture,engine);
 const browser=parseBrowserPast(bytes,flow!,engine),mcp=parsePastFile(bytes,flow!,engine);
 if(!('report' in row))throw new Error(row.error);
 expect(row.status).toBe('Ready');expect(row.hubTotal).toBe(109140.44);expect(row.workbookTotal).toBe(109140.44);
 expect(row.report).toEqual(mcp.report);expect(browser).toEqual(mcp);expect(read).toHaveBeenCalledTimes(1);expect('file' in row).toBe(false);
});