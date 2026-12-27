/* Si algo se rompe al dibujar la pantalla, en vez de quedar en blanco se explica qué pasó y se ofrece volver.
   El trabajo sigue en la copia automática: al recargar, el inicio ofrece recuperarlo. */
import { Component, type ReactNode } from 'react';

export class Falla extends Component<{ children: ReactNode }, { roto: boolean }> {
  state = { roto: false };
  static getDerivedStateFromError() { return { roto: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (!this.state.roto) return this.props.children;
    return (
      <main className="falla" role="alert">
        <h1>El editor se detuvo</h1>
        <p>Algo falló al mostrar el documento. Tu trabajo se guarda solo en este navegador: recarga y elige «Recuperar» para seguir donde estabas.</p>
        <button className="btn btn-primario" onClick={() => location.reload()} autoFocus>Recargar el editor</button>
      </main>
    );
  }
}
