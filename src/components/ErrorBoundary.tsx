import React from 'react';

interface Props { children: React.ReactNode }
interface State { error: Error | null }

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          height: '100vh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', fontFamily: 'monospace',
          padding: 32, background: '#fff', color: '#333'
        }}>
          <div style={{ fontSize: 32, marginBottom: 16 }}>❌</div>
          <div style={{ fontSize: 16, fontWeight: 'bold', marginBottom: 8 }}>
            レンダーエラーが発生しました
          </div>
          <pre style={{
            background: '#f5f5f5', padding: 16, borderRadius: 8,
            maxWidth: '80vw', overflow: 'auto', fontSize: 12, color: '#c00'
          }}>
            {this.state.error.message}
            {'\n\n'}
            {this.state.error.stack}
          </pre>
          <button
            style={{ marginTop: 16, padding: '8px 16px', cursor: 'pointer' }}
            onClick={() => this.setState({ error: null })}
          >
            再試行
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
