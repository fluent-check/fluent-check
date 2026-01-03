"""
Analysis for Study H5-E Phase 2: Pattern-Aware Shrinking Performance

Research Questions:
1. Does pattern-aware shrinking improve convergence speed (fewer steps)?
2. Does it improve reliability (finding minimal counterexample)?
3. Does it reduce wasted effort (rejections)?
"""

import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
from pathlib import Path

sns.set_style("whitegrid")
plt.rcParams['figure.figsize'] = (12, 8)

def load_data():
    path = Path('docs/evidence/raw/pattern-shrinking-performance.csv')
    if not path.exists():
        print(f"Error: {path} not found")
        return None
    return pd.read_csv(path)

def analyze_performance(df):
    print("\n" + "="*80)
    print("PERFORMANCE COMPARISON: BASELINE vs PATTERN-AWARE")
    print("="*80)

    # Pivot table to compare metrics
    pivot = df.groupby(['predicate_name', 'strategy']).agg({
        'shrink_steps': 'mean',
        'found_minimal': 'mean'
    }).reset_index()

    print("\nMean Shrink Steps & Correctness:")
    print(pivot)

    # Calculate improvement
    for pred in df['predicate_name'].unique():
        subset = df[df['predicate_name'] == pred]
        base = subset[subset['strategy'] == 'baseline']
        exp = subset[subset['strategy'] == 'pattern_aware']
        
        base_steps = base['shrink_steps'].mean()
        exp_steps = exp['shrink_steps'].mean()
        
        base_correct = base['found_minimal'].mean()
        exp_correct = exp['found_minimal'].mean()
        
        print(f"\nPredicate: {pred}")
        print(f"  Steps: {base_steps:.2f} -> {exp_steps:.2f} ({((exp_steps - base_steps)/base_steps):+.1%})")
        print(f"  Correct: {base_correct:.1%} -> {exp_correct:.1%}")

def main():
    df = load_data()
    if df is not None:
        analyze_performance(df)

if __name__ == '__main__':
    main()
