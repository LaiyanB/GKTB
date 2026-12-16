export async function loadAdmissions(url, signal, retry = false) {
  const response = await fetch(url, { signal, cache: retry ? 'reload' : 'default' })
    .catch(cause => { throw new Error('网络请求未完成，请检查连接后重试', { cause }) })
  if (!response.ok || !response.body) throw new Error(`请求失败（HTTP ${response.status}）`)
  if (typeof DecompressionStream === 'undefined') throw new Error('请升级浏览器后再试')

  // gzip 流会校验 CRC 和长度，截断或损坏的文件不能作为空结果返回。
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const { version, total, records } = await new Response(stream).json()
    .catch(cause => { throw new Error('数据文件损坏或下载不完整', { cause }) })
  if (version !== 1 || !Array.isArray(records) || !records.length || records.length !== total) {
    throw new Error('录取数据版本不符或内容不完整')
  }
  return records
}
