/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Joint-Group Splitter for Wide Hardy Cross Moment Distribution Tables (6–15 Spans)
 *
 * Splits wide continuous beam tables into balanced portrait-A4 sub-tables strictly
 * between joints so no interior joint is ever separated from its left/right members.
 */

export interface HardyJointGroup {
  jointIndex: number;
  label: string;
  colIndices: number[]; // [0] for left end, [2j-1, 2j] for interior joint j, [2N-1] for right end
}

export interface HardyTableChunk {
  partIndex: number;       // 1-based part number
  totalParts: number;      // 1 for <= 5 spans, 2 for 6–11 spans, 3 for 12–15 spans
  jointRangeLabel: string; // e.g. "Joints A–F"
  joints: HardyJointGroup[];
  colIndices: number[];    // flat member column indices included in this part
}

export function splitHardyCrossByJoints(
  jointLabels: string[],
  numMembers: number,
  maxColsPerPart = 11,
  singleTableThreshold = 10
): HardyTableChunk[] {
  const numSpans = Math.floor(numMembers / 2);
  if (numSpans <= 0 || jointLabels.length === 0) {
    return [];
  }

  // Build atomic joint groups (exterior ends have 1 member column; interior joints have 2)
  const allJoints: HardyJointGroup[] = [];
  for (let j = 0; j <= numSpans; j++) {
    const label = jointLabels[j] ?? String.fromCharCode(65 + j);
    if (j === 0) {
      allJoints.push({ jointIndex: j, label, colIndices: [0] });
    } else if (j === numSpans) {
      allJoints.push({ jointIndex: j, label, colIndices: [numMembers - 1] });
    } else {
      allJoints.push({ jointIndex: j, label, colIndices: [2 * j - 1, 2 * j] });
    }
  }

  // Up to 5 spans (<= 10 member columns): keep as a single full-width table
  if (numMembers <= singleTableThreshold) {
    const firstLbl = allJoints[0].label;
    const lastLbl = allJoints[allJoints.length - 1].label;
    return [
      {
        partIndex: 1,
        totalParts: 1,
        jointRangeLabel: `Joints ${firstLbl}–${lastLbl}`,
        joints: allJoints,
        colIndices: allJoints.flatMap((g) => g.colIndices),
      },
    ];
  }

  // 6+ spans: partition into balanced chunks of <= maxColsPerPart member columns
  const totalParts = Math.ceil(numMembers / maxColsPerPart);
  const chunks: HardyTableChunk[] = [];
  let cursor = 0;
  let remainingCols = numMembers;

  for (let p = 0; p < totalParts; p++) {
    const partsLeft = totalParts - p;
    const picked: HardyJointGroup[] = [];
    let pickedCols = 0;

    if (partsLeft === 1) {
      while (cursor < allJoints.length) {
        picked.push(allJoints[cursor]);
        pickedCols += allJoints[cursor].colIndices.length;
        cursor++;
      }
    } else {
      const targetCols = Math.min(maxColsPerPart, Math.ceil(remainingCols / partsLeft));
      while (cursor < allJoints.length) {
        // Reserve at least one joint for each remaining part
        const jointsRemainingAfterThis = allJoints.length - cursor - 1;
        if (jointsRemainingAfterThis < partsLeft - 1) break;

        const nextGroup = allJoints[cursor];
        const nextCols = nextGroup.colIndices.length;

        if (picked.length === 0) {
          picked.push(nextGroup);
          pickedCols += nextCols;
          cursor++;
          continue;
        }

        const candidateCols = pickedCols + nextCols;
        if (candidateCols > maxColsPerPart) break;

        // Also ensure the remaining columns can still fit in (partsLeft - 1) * maxColsPerPart
        const colsLeftIfStopped = remainingCols - pickedCols;
        const mustTakeMore = colsLeftIfStopped > (partsLeft - 1) * maxColsPerPart;
        const closerOrEqualToTarget =
          Math.abs(candidateCols - targetCols) <= Math.abs(pickedCols - targetCols);

        if (mustTakeMore || closerOrEqualToTarget) {
          picked.push(nextGroup);
          pickedCols += nextCols;
          cursor++;
        } else {
          break;
        }
      }
    }

    remainingCols -= pickedCols;
    if (picked.length > 0) {
      const firstLbl = picked[0].label;
      const lastLbl = picked[picked.length - 1].label;
      chunks.push({
        partIndex: chunks.length + 1,
        totalParts,
        jointRangeLabel:
          firstLbl === lastLbl ? `Joint ${firstLbl}` : `Joints ${firstLbl}–${lastLbl}`,
        joints: picked,
        colIndices: picked.flatMap((g) => g.colIndices),
      });
    }
  }

  // Normalize totalParts in case actual count differs
  chunks.forEach((c, idx) => {
    c.partIndex = idx + 1;
    c.totalParts = chunks.length;
  });

  return chunks;
}
