import test from 'node:test';
import assert from 'node:assert/strict';
import {assertIsolatedPreview,IA27_STAGING_URL} from '../src/integrations/supabase/preview-guard.ts';
test('preview permits only expected staging project',()=>assert.doesNotThrow(()=>assertIsolatedPreview(IA27_STAGING_URL,'true','deploy-preview')));
test('preview rejects missing URL',()=>assert.throws(()=>assertIsolatedPreview(undefined,'true','deploy-preview')));
test('preview rejects other project',()=>assert.throws(()=>assertIsolatedPreview('https://example.supabase.co','true','deploy-preview')));
test('server runtime context enforces guard independently',()=>assert.throws(()=>assertIsolatedPreview('https://example.supabase.co',undefined,'deploy-preview')));
test('normal production deployment remains unchanged',()=>assert.doesNotThrow(()=>assertIsolatedPreview('https://example.supabase.co',undefined,'production')));
