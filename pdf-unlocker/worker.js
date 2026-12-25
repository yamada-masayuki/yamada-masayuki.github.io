// qpdf runs in a dedicated worker. All inputs and outputs stay in RAM.
import { inspect, decrypt, check } from './vendor/index.js';

self.onmessage = async ({data}) => {
  const {buffer, password} = data;
  try {
    const input = new Uint8Array(buffer);
    let before = await inspect(input);
    let effectivePassword = "";
    if (before.needsPassword) {
      if (!password) throw new Error('閲覧パスワードが必要です。');
      before = await inspect(input, password);
      effectivePassword = password;
    }
    if (!before.encrypted) {
      self.postMessage({kind:'plain', pages:before.pageCount});
      return;
    }
    const result = await decrypt(input, effectivePassword);
    const after = await inspect(result.bytes);
    if (after.encrypted || after.pageCount !== before.pageCount) {
      throw new Error('変換後の暗号化状態またはページ数の確認に失敗しました。');
    }
    const verified = await check(result.bytes);
    self.postMessage({
      kind:'ok', buffer:result.bytes.buffer, pages:after.pageCount,
      warnings:before.warnings.length + result.warnings.length + after.warnings.length + verified.warnings.length
    }, [result.bytes.buffer]);
  } catch(error) {
    const message = error.code === 'WRONG_PASSWORD' ? 'パスワードが正しくありません。' :
      error.code === 'WASM_ERROR' ? 'PDF処理エンジンの初期化または実行に失敗しました。' :
      error.code === 'QPDF_ERROR' ? 'PDFを処理できません。破損や未対応の保護方式が考えられます。' :
      error.message || '処理に失敗しました。';
    self.postMessage({kind:'error', message});
  }
};
