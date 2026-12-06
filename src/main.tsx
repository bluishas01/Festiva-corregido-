import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Guard React DOM placement against third-party browser extensions or auto-translators
// wrapping text nodes in extra elements (which causes NotFoundError on insertBefore/removeChild).
if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (child.parentNode !== this) {
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(newNode: T, referenceNode: Node | null): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      let anchor: Node | null = referenceNode.parentNode;
      while (anchor && anchor.parentNode !== this) {
        anchor = anchor.parentNode;
      }
      if (anchor) {
        return originalInsertBefore.call(this, newNode, anchor) as T;
      }
      return this.appendChild(newNode);
    }
    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };
}

createRoot(document.getElementById('root')!).render(<App />);
