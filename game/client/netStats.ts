// ============================================
// RTS Multiplayer Game - Network Statistics
// ============================================

export interface NetworkMetrics {
  // Messages
  messagesSent: number;
  messagesReceived: number;
  messagesPerSecondIn: number;
  messagesPerSecondOut: number;
  
  // Bytes
  bytesSent: number;
  bytesReceived: number;
  bytesPerSecondIn: number;
  bytesPerSecondOut: number;
  
  // Connection
  connected: boolean;
  latency: number; // RTT in ms
  
  // Per-message-type breakdown
  messagesByType: Record<string, { count: number; bytes: number }>;
  
  // Diff compression stats
  fullUpdates: number;
  diffUpdates: number;
  avgDiffSize: number;
  avgFullSize: number;
  compressionRatio: number; // 0-1, lower is better
}

export class NetworkStats {
  // Cumulative totals
  private messagesSent = 0;
  private messagesReceived = 0;
  private bytesSent = 0;
  private bytesReceived = 0;
  
  // Per-second tracking
  private messagesInThisSecond = 0;
  private messagesOutThisSecond = 0;
  private bytesInThisSecond = 0;
  private bytesOutThisSecond = 0;
  
  // Calculated rates (updated every second)
  private messagesPerSecondIn = 0;
  private messagesPerSecondOut = 0;
  private bytesPerSecondIn = 0;
  private bytesPerSecondOut = 0;
  
  // Latency
  private latency = 0;
  private pingStartTime = 0;
  private connected = false;
  
  // Message type breakdown
  private messagesByType: Record<string, { count: number; bytes: number }> = {};
  
  // Diff compression tracking
  private fullUpdates = 0;
  private diffUpdates = 0;
  private totalFullBytes = 0;
  private totalDiffBytes = 0;
  
  // Interval for rate calculation
  private rateInterval: number | null = null;
  
  constructor() {
    this.startRateCalculation();
  }
  
  private startRateCalculation(): void {
    // Calculate rates every second
    this.rateInterval = window.setInterval(() => {
      this.messagesPerSecondIn = this.messagesInThisSecond;
      this.messagesPerSecondOut = this.messagesOutThisSecond;
      this.bytesPerSecondIn = this.bytesInThisSecond;
      this.bytesPerSecondOut = this.bytesOutThisSecond;
      
      // Reset per-second counters
      this.messagesInThisSecond = 0;
      this.messagesOutThisSecond = 0;
      this.bytesInThisSecond = 0;
      this.bytesOutThisSecond = 0;
    }, 1000);
  }
  
  /**
   * Record an outgoing message
   */
  recordMessageSent(data: string, messageType?: string): void {
    const bytes = new Blob([data]).size;
    
    this.messagesSent++;
    this.bytesSent += bytes;
    this.messagesOutThisSecond++;
    this.bytesOutThisSecond += bytes;
    
    // Track by type
    if (messageType) {
      if (!this.messagesByType[messageType]) {
        this.messagesByType[messageType] = { count: 0, bytes: 0 };
      }
      this.messagesByType[messageType].count++;
      this.messagesByType[messageType].bytes += bytes;
    }
  }
  
  /**
   * Record an incoming message
   */
  recordMessageReceived(data: string, messageType?: string): void {
    const bytes = new Blob([data]).size;
    
    this.messagesReceived++;
    this.bytesReceived += bytes;
    this.messagesInThisSecond++;
    this.bytesInThisSecond += bytes;
    
    // Track by type
    if (messageType) {
      if (!this.messagesByType[messageType]) {
        this.messagesByType[messageType] = { count: 0, bytes: 0 };
      }
      this.messagesByType[messageType].count++;
      this.messagesByType[messageType].bytes += bytes;
      
      // Track diff compression
      if (messageType === 'update') {
        this.fullUpdates++;
        this.totalFullBytes += bytes;
      } else if (messageType === 'updateDiff') {
        this.diffUpdates++;
        this.totalDiffBytes += bytes;
      }
    }
  }
  
  /**
   * Start a ping measurement
   */
  startPing(): void {
    this.pingStartTime = performance.now();
  }
  
  /**
   * Complete a ping measurement
   */
  completePing(): void {
    if (this.pingStartTime > 0) {
      this.latency = Math.round(performance.now() - this.pingStartTime);
      this.pingStartTime = 0;
    }
  }
  
  /**
   * Set latency directly (from ping/pong measurement)
   */
  setLatency(latencyMs: number): void {
    this.latency = Math.round(latencyMs);
  }
  
  /**
   * Set connection status
   */
  setConnected(connected: boolean): void {
    this.connected = connected;
    if (!connected) {
      this.latency = 0;
    }
  }
  
  /**
   * Get current metrics snapshot
   */
  getMetrics(): NetworkMetrics {
    const avgFullSize = this.fullUpdates > 0 ? this.totalFullBytes / this.fullUpdates : 0;
    const avgDiffSize = this.diffUpdates > 0 ? this.totalDiffBytes / this.diffUpdates : 0;
    const compressionRatio = avgFullSize > 0 ? avgDiffSize / avgFullSize : 0;
    
    return {
      messagesSent: this.messagesSent,
      messagesReceived: this.messagesReceived,
      messagesPerSecondIn: this.messagesPerSecondIn,
      messagesPerSecondOut: this.messagesPerSecondOut,
      bytesSent: this.bytesSent,
      bytesReceived: this.bytesReceived,
      bytesPerSecondIn: this.bytesPerSecondIn,
      bytesPerSecondOut: this.bytesPerSecondOut,
      connected: this.connected,
      latency: this.latency,
      messagesByType: { ...this.messagesByType },
      fullUpdates: this.fullUpdates,
      diffUpdates: this.diffUpdates,
      avgDiffSize,
      avgFullSize,
      compressionRatio,
    };
  }
  
  /**
   * Format bytes for display
   */
  static formatBytes(bytes: number, decimals: number = 0): string {
    if (bytes < 1024) {
      return decimals > 0 ? `${bytes.toFixed(decimals)} B` : `${Math.round(bytes)} B`;
    }
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(decimals || 1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(decimals || 2)} MB`;
  }
  
  /**
   * Format rate for display (bytes per second)
   */
  static formatRate(bytesPerSecond: number): string {
    if (bytesPerSecond < 1024) return `${bytesPerSecond} B/s`;
    if (bytesPerSecond < 1024 * 1024) return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`;
    return `${(bytesPerSecond / (1024 * 1024)).toFixed(2)} MB/s`;
  }
  
  /**
   * Get a formatted summary string
   */
  getFormattedSummary(): string {
    const m = this.getMetrics();
    return [
      `📡 ${m.connected ? 'Connected' : 'Disconnected'}`,
      `⏱️ ${m.latency}ms`,
      `↓ ${m.messagesPerSecondIn} msg/s (${NetworkStats.formatRate(m.bytesPerSecondIn)})`,
      `↑ ${m.messagesPerSecondOut} msg/s (${NetworkStats.formatRate(m.bytesPerSecondOut)})`,
    ].join(' | ');
  }
  
  /**
   * Reset all statistics
   */
  reset(): void {
    this.messagesSent = 0;
    this.messagesReceived = 0;
    this.bytesSent = 0;
    this.bytesReceived = 0;
    this.messagesInThisSecond = 0;
    this.messagesOutThisSecond = 0;
    this.bytesInThisSecond = 0;
    this.bytesOutThisSecond = 0;
    this.messagesPerSecondIn = 0;
    this.messagesPerSecondOut = 0;
    this.bytesPerSecondIn = 0;
    this.bytesPerSecondOut = 0;
    this.messagesByType = {};
    this.fullUpdates = 0;
    this.diffUpdates = 0;
    this.totalFullBytes = 0;
    this.totalDiffBytes = 0;
  }
  
  /**
   * Cleanup
   */
  destroy(): void {
    if (this.rateInterval !== null) {
      clearInterval(this.rateInterval);
      this.rateInterval = null;
    }
  }
}
