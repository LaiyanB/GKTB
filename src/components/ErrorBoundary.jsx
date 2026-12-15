import { Component } from 'react'

function errorSummary(error) {
  if (!error) return ''
  const name = error.name && error.name !== 'Error' ? `${error.name}: ` : ''
  const message = error.message || String(error)
  return `${name}${message}`.slice(0, 500)
}

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, errorInfo: null }
    this.handleReload = this.handleReload.bind(this)
    this.handleReset = this.handleReset.bind(this)
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo })
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('ErrorBoundary 捕获到未处理的渲染异常:', error, errorInfo)
    }
  }

  handleReload() {
    window.location.reload()
  }

  handleReset() {
    this.setState({ error: null, errorInfo: null })
    if (typeof this.props.onReset === 'function') this.props.onReset()
  }

  render() {
    const { error, errorInfo } = this.state
    if (!error) return this.props.children

    return (
      <div className="error-boundary-page" role="alert">
        <div className="error-boundary-card">
          <p className="error-boundary-eyebrow">页面异常</p>
          <h1>页面遇到未预期的异常</h1>
          <p className="error-boundary-lead">
            页面渲染时发生了意外错误，已暂停当前内容展示。你可以尝试恢复，或刷新页面重新加载。
          </p>
          <details className="error-boundary-details">
            <summary>查看错误摘要</summary>
            <pre className="error-boundary-summary">{errorSummary(error)}</pre>
            {errorInfo?.componentStack && (
              <pre className="error-boundary-stack">{String(errorInfo.componentStack).slice(0, 2000)}</pre>
            )}
          </details>
          <div className="error-boundary-actions">
            <button type="button" className="stripe-cta-primary" onClick={this.handleReload}>刷新页面</button>
            <button type="button" className="stripe-cta-secondary" onClick={this.handleReset}>尝试恢复</button>
          </div>
        </div>
      </div>
    )
  }
}
