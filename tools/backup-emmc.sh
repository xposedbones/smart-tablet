#!/bin/bash
# Full verified eMMC backup over ADB for PF1007L (20260903).
# Read-only on the frame. Per-chunk SHA-256 verified on host AND device.
set -u

ADB="${ADB:-adb}"
DEV=/dev/block/mmcblk0
TOTAL=30777344          # total sectors (from /sys/block/mmcblk0/size)
CHUNK=131072           # 64 MiB in 512-byte sectors
OUT="${OUT:-$PWD/frame-backups}"
IMG="$OUT/emmc-full.img"
MAN="$OUT/manifest.tsv"
LOG="$OUT/backup.log"
mkdir -p "$OUT"

log(){ echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }

NCHUNKS=$(( (TOTAL + CHUNK - 1) / CHUNK ))
EXPECTED_BYTES=$(( TOTAL * 512 ))

# ---- resume support ----
done_chunks=0
if [ -f "$MAN" ]; then done_chunks=$(wc -l < "$MAN" | tr -d ' '); fi
if [ "$done_chunks" -gt 0 ]; then
  valid_bytes=$(awk -F'\t' '{s+=$4} END{print s}' "$MAN")
  cur=$(stat -c %s "$IMG" 2>/dev/null || echo 0)
  if [ "$cur" -ne "$valid_bytes" ]; then
    log "Resuming: truncating image from $cur to verified $valid_bytes bytes ($done_chunks chunks)"
    # truncate to valid_bytes
    if command -v truncate >/dev/null 2>&1; then truncate -s "$valid_bytes" "$IMG"; else
      dd if="$IMG" of="$IMG.tmp" bs=1M count=$(( valid_bytes/1048576 )) 2>/dev/null; mv "$IMG.tmp" "$IMG"; fi
  fi
  log "Resuming from chunk $done_chunks of $NCHUNKS"
fi

log "Starting backup: $NCHUNKS chunks, expecting $EXPECTED_BYTES bytes total"

read_chunk_host(){ # skip cnt outfile  (busybox dd: toolbox/toybox dd overflows lseek past 2 GiB)
  "$ADB" exec-out "busybox dd if=$DEV bs=512 skip=$1 count=$2 2>/dev/null" > "$3"
}
dev_sha(){ # skip cnt
  "$ADB" shell "busybox dd if=$DEV bs=512 skip=$1 count=$2 2>/dev/null | busybox sha256sum" | cut -d' ' -f1
}

i=$done_chunks
while [ "$i" -lt "$NCHUNKS" ]; do
  skip=$(( i * CHUNK ))
  rem=$(( TOTAL - skip ))
  cnt=$CHUNK; [ "$rem" -lt "$CHUNK" ] && cnt=$rem
  exp=$(( cnt * 512 ))
  tmp="$OUT/.chunk.tmp"
  ok=0
  for attempt in 1 2 3; do
    read_chunk_host "$skip" "$cnt" "$tmp"
    bytes=$(stat -c %s "$tmp")
    if [ "$bytes" -ne "$exp" ]; then log "chunk $i attempt $attempt SIZE got=$bytes exp=$exp, retry"; sleep 2; continue; fi
    hsha=$(sha256sum "$tmp" | cut -d' ' -f1)
    dsha=$(dev_sha "$skip" "$cnt")
    if [ "$hsha" != "$dsha" ]; then log "chunk $i attempt $attempt SHA mismatch host=$hsha dev=$dsha, retry"; sleep 2; continue; fi
    ok=1; break
  done
  if [ "$ok" -ne 1 ]; then log "FATAL: chunk $i failed after retries. Aborting."; rm -f "$tmp"; exit 1; fi
  cat "$tmp" >> "$IMG"; rm -f "$tmp"
  printf '%d\t%d\t%d\t%d\t%s\n' "$i" "$skip" "$cnt" "$bytes" "$hsha" >> "$MAN"
  if [ $(( i % 10 )) -eq 0 ] || [ "$i" -eq $(( NCHUNKS - 1 )) ]; then
    pct=$(( (i+1) * 100 / NCHUNKS ))
    log "chunk $i/$((NCHUNKS-1)) ok ($pct%)"
  fi
  i=$(( i + 1 ))
done

log "All chunks transferred. Verifying image..."
size=$(stat -c %s "$IMG")
log "Image size: $size (expected $EXPECTED_BYTES)"
[ "$size" -eq "$EXPECTED_BYTES" ] || { log "FATAL: size mismatch"; exit 1; }

# Independent partition re-reads: boot(p6 @172032,65536), recovery(p9 @2400256... compute), env(p5)
verify_part(){ # name start_sector count
  local name=$1 start=$2 cnt=$3
  local img_sha dev_sha2
  img_sha=$(dd if="$IMG" bs=512 skip="$start" count="$cnt" 2>/dev/null | sha256sum | cut -d' ' -f1)
  dev_sha2=$("$ADB" shell "busybox dd if=$DEV bs=512 skip=$start count=$cnt 2>/dev/null | busybox sha256sum" | cut -d' ' -f1)
  if [ "$img_sha" = "$dev_sha2" ]; then log "VERIFY $name OK ($img_sha)"; else log "VERIFY $name MISMATCH img=$img_sha dev=$dev_sha2"; fi
}

# partition geometry from /proc/partitions (#blocks are 1KiB -> *2 for sectors); starts read from sysfs
BOOT_START=$("$ADB" shell cat /sys/class/block/mmcblk0p6/start | tr -d '\r')
BOOT_CNT=$("$ADB" shell cat /sys/class/block/mmcblk0p6/size | tr -d '\r')
REC_START=$("$ADB" shell cat /sys/class/block/mmcblk0p9/start | tr -d '\r')
REC_CNT=$("$ADB" shell cat /sys/class/block/mmcblk0p9/size | tr -d '\r')
ENV_START=$("$ADB" shell cat /sys/class/block/mmcblk0p5/start | tr -d '\r')
ENV_CNT=$("$ADB" shell cat /sys/class/block/mmcblk0p5/size | tr -d '\r')
log "boot start=$BOOT_START size=$BOOT_CNT ; recovery start=$REC_START size=$REC_CNT ; env start=$ENV_START size=$ENV_CNT"
verify_part boot "$BOOT_START" "$BOOT_CNT"
verify_part recovery "$REC_START" "$REC_CNT"
verify_part env "$ENV_START" "$ENV_CNT"

# T6 compatibility gate: boot image hash over 31028 sectors from 172032
T6=$(dd if="$IMG" bs=512 skip=172032 count=31028 2>/dev/null | sha256sum | cut -d' ' -f1)
log "T6 boot-image sha256 (31028 sectors @172032): $T6"
log "T6 expected for 20260903 (#351/#377):        e7948698ceed44b57591f5b6366293374896cb826695822a6b03924816d177f5"
if [ "$T6" = "e7948698ceed44b57591f5b6366293374896cb826695822a6b03924816d177f5" ]; then log "T6 MATCH: backup matches documented 20260903 boot image"; else log "T6 DIFF: investigate before any write"; fi

# Full-image host sha (for records)
log "Computing full-image SHA-256 (local, for records)..."
FULL=$(sha256sum "$IMG" | cut -d' ' -f1)
log "FULL IMAGE SHA-256: $FULL"
log "BACKUP COMPLETE"
