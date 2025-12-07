// src/components/Web3Connection.js
import React from 'react';
import './Web3Connection.css';
import { useConsentContract } from '../hooks/useConsentContract';

function shortenAddress(address) {
  if (!address) return '';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function Web3Connection() {
  const {
    account,
    isCorrectNetwork,
    loading,
    error,
    connect,
  } = useConsentContract();

  const renderStatus = () => {
    if (loading) {
      return <p className="web3-status web3-status--loading">Connecting to wallet…</p>;
    }

    if (!window.ethereum) {
      return (
        <p className="web3-status web3-status--error">
          MetaMask not detected. Please install MetaMask to continue.
        </p>
      );
    }

    if (isCorrectNetwork === false) {
      return (
        <p className="web3-status web3-status--error">
          Wrong network. Please switch MetaMask to <strong>Hardhat Local (chainId 1337)</strong>.
        </p>
      );
    }

    if (account) {
      return (
        <div className="web3-connected">
          <p className="web3-status web3-status--success">
            Connected as <span className="web3-address">{shortenAddress(account)}</span>
          </p>
          <p className="web3-subtext">
            You can now view blockchain consent history and approve/deny access requests.
          </p>
        </div>
      );
    }

    return (
      <p className="web3-status web3-status--info">
        Connect your wallet to start interacting with patient consent on-chain.
      </p>
    );
  };

  return (
    <div className="web3-connection-card">
      <div className="web3-header">
        <h2>Web3 Connection</h2>
        <button
          className="web3-connect-btn"
          onClick={connect}
          disabled={loading}
        >
          {account ? 'Reconnect Wallet' : 'Connect Wallet'}
        </button>
      </div>

      {renderStatus()}

      {error && (
        <p className="web3-status web3-status--error">
          {error}
        </p>
      )}
    </div>
  );
}
