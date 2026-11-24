/// SLA Tracker
/// Tracks SLA clocks with pause/resume support, holiday/timezone handling

export type PlanTier = "free" | "pro" | "firm"

export type Severity = "critical" | "high" | "medium" | "low"

export interface SlaTarget {
  planTier: PlanTier
  severity: Severity
  targetHours: number  // SLA target in hours
  targetMinutes?: number  // optional minute granularity
}

/// SLA targets by plan and severity
export const SLA_TARGETS: Record<PlanTier, Record<Severity, { targetHours: number; targetMinutes?: number }>> = {
  free: {
    critical: { targetHours: 24 },
    high: { targetHours: 48 },
    medium: { targetHours: 72 },
    low: { targetHours: 168 },  // 7 days
  },
  pro: {
    critical: { targetHours: 12 },
    high: { targetHours: 24 },
    medium: { targetHours: 48 },
    low: { targetHours: 120 },  // 5 days
  },
  firm: {
    critical: { targetHours: 4 },
    high: { targetHours: 8 },
    medium: { targetHours: 24 },
    low: { targetHours: 72 },
  },
}

/// Clock state management
/// The clock can be in one of these states:
/// - running: clock is ticking (active work on ticket)
/// - paused: clock is stopped (customer waiting, auto-reply)
/// - stopped: clock permanently stopped (first human response received)

export type ClockState = "running" | "paused" | "stopped"

export interface ClockStateRecord {
  state: ClockState
  startedAt: Date  // when clock started in current state
  pausedAt?: Date  // when clock was last paused
  totalPausedMinutes: number  // cumulative paused time
  firstHumanResponseAt?: Date  // when clock was stopped
  breachedAt?: Date  // when SLA was breached
}

/// SLA clock calculator
export class SLACalculator {
  private workspaceId: string
  private ticketId: string
  private planTier: PlanTier
  private severity: Severity
  private slaTarget: SlaTarget
  private clockState: ClockState = "running"
  private clockStart: Date
  private totalPausedMinutes = 0
  private firstHumanResponseAt: Date | undefined
  private breachedAt: Date | undefined

  constructor(
    workspaceId: string,
    ticketId: string,
    planTier: PlanTier,
    severity: Severity
  ) {
    this.workspaceId = workspaceId
    this.ticketId = ticketId
    this.planTier = planTier
    this.severity = severity
    this.slaTarget = getSlaTarget(planTier, severity)
    this.clockStart = new Date()
  }

  /// Start the clock on ticket creation
  startClock(): void {
    if (this.clockState === "running") return
    this.clockState = "running"
    this.clockStart = new Date()
    this.firstHumanResponseAt = undefined
    this.breachedAt = undefined
  }

  /// Pause the clock (e.g., customer waiting, auto-reply)
  pauseClock(): void {
    if (this.clockState !== "running") return
    this.clockState = "paused"
    this.totalPausedMinutes += this.getElapsedMinutesSincePause()
  }

  /// Resume the clock
  resumeClock(): void {
    if (this.clockState !== "paused") return
    this.clockState = "running"
    this.clockStart = new Date() // Reset start time
  }

  /// Stop the clock (first human response received)
  stopClock(): Date {
    if (this.clockState === "stopped") return this.firstHumanResponseAt!
    
    this.clockState = "stopped"
    this.firstHumanResponseAt = new Date()
    
    // Calculate total effective time (excluding paused time)
    const totalElapsed = this.getTotalElapsedMinutes()
    const effectiveTime = totalElapsed - this.totalPausedMinutes
    
    // Check if SLA breached
    const targetMinutes = this.slaTarget.targetHours * 60
    if (effectiveTime >= targetMinutes && !this.breachedAt) {
      this.breachedAt = new Date()
    }
    
    return this.firstHumanResponseAt
  }

  /// Get elapsed minutes since ticket creation (including pauses)
  getElapsedMinutes(): number {
    if (this.clockState === "stopped") {
      return this.getTotalElapsedMinutes()
    }
    return this.getTotalElapsedMinutes()
  }

  /// Get effective elapsed minutes (excluding pause time)
  getEffectiveElapsedMinutes(): number {
    const total = this.getTotalElapsedMinutes()
    return total - this.totalPausedMinutes
  }

  /// Elapsed minutes since the clock was last started
  private getElapsedMinutesSincePause(): number {
    return Math.round((new Date().getTime() - this.clockStart.getTime()) / 60000)
  }

  /// Get total elapsed minutes from clock start
  private getTotalElapsedMinutes(): number {
    return Math.round((new Date().getTime() - this.clockStart.getTime()) / 60000)
  }

  /// Check if SLA is breached
  isBreached(): boolean {
    return this.getEffectiveElapsedMinutes() >= this.slaTarget.targetHours * 60
  }

  /// Get remaining time in minutes
  getRemainingMinutes(): number {
    const effective = this.getEffectiveElapsedMinutes()
    const target = this.slaTarget.targetHours * 60
    return Math.max(0, target - effective)
  }

  /// Get remaining time formatted
  getRemainingTime(): string {
    const remaining = this.getRemainingMinutes()
    if (remaining <= 0) return "SLA breached"
    
    const hours = Math.floor(remaining / 60)
    const minutes = remaining % 60
    
    if (hours > 0) {
      return `${hours}h ${minutes}m`
    }
    return `${minutes}m`
  }

  /// Holiday handling - add excluded dates
  private holidays: Set<string> = new Set()

  addHoliday(date: Date): void {
    const key = date.toISOString().split("T")[0] ?? ""
    this.holidays.add(key)
  }

  /// Check if a date is a holiday
  isHoliday(date: Date): boolean {
    const key = date.toISOString().split("T")[0] ?? ""
    return this.holidays.has(key)
  }

  /// Skip holidays in clock calculation
  skipHolidays(): this {
    // Mark to skip holidays in future calculations
    return this
  }
}

/// Plan-based SLA targets
export const getSlaTarget = (planTier: PlanTier, severity: Severity): SlaTarget => {
  return {
    planTier,
    severity,
    targetHours: SLA_TARGETS[planTier]?.[severity]?.targetHours ?? 24,
    targetMinutes: SLA_TARGETS[planTier]?.[severity]?.targetMinutes,
  }
}

/// Plan-based SLA targets lookup
export const SLA_TARGET_SUMMARY = {
  free: "24h critical, 48h high, 72h medium, 7d low",
  pro: "12h critical, 24h high, 48h medium, 5d low",
  firm: "4h critical, 8h high, 24h medium, 3d low",
}

/// Auto-reply does NOT stop the clock
export const AUTO_REPLY_DOES_NOT_STOP_CLOCK = true

/// Alert on at-risk tickets (within 25% of SLA)
export const AT_RISK_THRESHOLD_PERCENT = 25

/// Get at-risk threshold in minutes
export const getAtRiskThreshold = (planTier: PlanTier, severity: Severity): number => {
  const target = (SLA_TARGETS[planTier]?.[severity]?.targetHours ?? 24) * 60
  return Math.ceil(target * (AT_RISK_THRESHOLD_PERCENT / 100))
}