"""
Analysis for Study H5-E Phase 1: Pattern Recognition Accuracy

Research Questions:
1. How accurately can we detect predicate patterns from sampling statistics?
2. Which pattern types are easiest/hardest to detect?
3. Is the confidence score well-calibrated (higher confidence = higher accuracy)?
4. What is the impact of sample size on detection accuracy?
"""

import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import seaborn as sns
from pathlib import Path
from scipy import stats

# Configure plotting
sns.set_style("whitegrid")
plt.rcParams['figure.figsize'] = (12, 8)
plt.rcParams['font.size'] = 10

def load_data():
    """Load the study results"""
    data_path = Path('docs/evidence/raw/pattern-recognition.csv')
    if not data_path.exists():
        print(f"Error: Data file not found at {data_path}")
        return None
    df = pd.read_csv(data_path)
    return df

def analyze_overall_accuracy(df):
    """Analyze overall detection accuracy"""
    print("\n" + "="*80)
    print("OVERALL ACCURACY")
    print("="*80)

    # Filter out where we expected 'unknown' unless we want to count correct identification of unknown
    # For now, let's look at all data
    
    total = len(df)
    correct = df['is_correct'].sum()
    accuracy = correct / total

    print(f"\nTotal Trials: {total}")
    print(f"Correct Detections: {correct}")
    print(f"Overall Accuracy: {accuracy:.1%}")

    # By sample size
    print("\nAccuracy by Sample Size:")
    for size in sorted(df['sample_size'].unique()):
        subset = df[df['sample_size'] == size]
        acc = subset['is_correct'].sum() / len(subset)
        print(f"  n={size}: {acc:.1%} ({subset['is_correct'].sum()}/{len(subset)})")

def analyze_by_pattern_type(df):
    """Analyze accuracy by expected pattern type"""
    print("\n" + "="*80)
    print("ACCURACY BY PATTERN TYPE")
    print("="*80)

    # Use the largest sample size for 'best case' analysis
    max_sample = df['sample_size'].max()
    df_main = df[df['sample_size'] == max_sample].copy()

    pattern_acc = df_main.groupby('expected_type')['is_correct'].agg(['count', 'sum', 'mean']).sort_values('mean', ascending=False)
    pattern_acc.columns = ['Total', 'Correct', 'Accuracy']
    
    print(f"\nResults for n={max_sample}:")
    print(pattern_acc)
    
    # Detailed breakdown
    print("\nDetailed Breakdown:")
    for p_type in pattern_acc.index:
        row = pattern_acc.loc[p_type]
        print(f"  {p_type:15s}: {row['Accuracy']:.1%} ({int(row['Correct'])}/{int(row['Total'])})")

def analyze_confusion_matrix(df):
    """Generate confusion matrix"""
    print("\n" + "="*80)
    print("CONFUSION MATRIX")
    print("="*80)
    
    max_sample = df['sample_size'].max()
    df_main = df[df['sample_size'] == max_sample].copy()
    
    confusion = pd.crosstab(
        df_main['expected_type'], 
        df_main['detected_type'], 
        normalize='index'
    )
    
    print(f"\nConfusion Matrix (Rows=Expected, Cols=Detected, n={max_sample}):")
    # formatted print
    print(confusion.round(2))

def analyze_confidence(df):
    """Analyze confidence scores"""
    print("\n" + "="*80)
    print("CONFIDENCE CALIBRATION")
    print("="*80)
    
    # Bin confidence scores
    df['conf_bin'] = pd.cut(df['detected_confidence'], bins=[0, 0.2, 0.4, 0.6, 0.8, 1.0])
    
    calibration = df.groupby('conf_bin', observed=True)['is_correct'].agg(['count', 'mean'])
    
    print("\nAccuracy by Confidence Level:")
    print(calibration)
    
    # Check if high confidence implies high accuracy
    high_conf = df[df['detected_confidence'] >= 0.8]
    if len(high_conf) > 0:
        high_conf_acc = high_conf['is_correct'].mean()
        print(f"\nHigh Confidence (>=0.8) Accuracy: {high_conf_acc:.1%} (n={len(high_conf)})")

def create_visualizations(df):
    """Create visualizations for pattern recognition accuracy"""
    figures_dir = Path('docs/evidence/figures')
    figures_dir.mkdir(exist_ok=True, parents=True)

    max_sample = df['sample_size'].max()
    df_main = df[df['sample_size'] == max_sample].copy()

    # 1. Accuracy by Pattern Type & Sample Size
    fig, axes = plt.subplots(1, 2, figsize=(16, 6))

    # (A) Accuracy by Pattern Type (for max sample size)
    ax = axes[0]
    pattern_acc = df_main.groupby('expected_type')['is_correct'].mean().sort_values()
    pattern_acc.plot(kind='barh', color='#3498db', ax=ax)
    ax.set_title(f'Detection Accuracy by Pattern Type (n={max_sample})', fontweight='bold')
    ax.set_xlabel('Accuracy')
    ax.set_xlim(0, 1.1)
    ax.grid(True, alpha=0.3)

    # (B) Accuracy by Sample Size (Line plot)
    ax = axes[1]
    size_acc = df.groupby('sample_size')['is_correct'].mean()
    ax.plot(size_acc.index, size_acc.values, marker='o', linewidth=2, color='#e67e22')
    ax.set_title('Detection Accuracy vs. Sample Size', fontweight='bold')
    ax.set_xlabel('Number of Samples')
    ax.set_ylabel('Overall Accuracy')
    ax.set_ylim(0, 1.0)
    ax.set_xticks(size_acc.index)
    ax.grid(True, alpha=0.3)

    plt.tight_layout()
    plt.savefig(figures_dir / 'pattern-recognition-accuracy.png', dpi=300)
    plt.close()

    # 2. Confusion Matrix Heatmap
    plt.figure(figsize=(10, 8))
    confusion = pd.crosstab(
        df_main['expected_type'], 
        df_main['detected_type'], 
        normalize='index'
    )
    sns.heatmap(confusion, annot=True, cmap='Blues', fmt='.2f', cbar_kws={'label': 'Proportion'})
    plt.title(f'Confusion Matrix: Expected vs. Detected Pattern (n={max_sample})', fontweight='bold')
    plt.ylabel('Expected Pattern')
    plt.xlabel('Detected Pattern')
    plt.tight_layout()
    plt.savefig(figures_dir / 'pattern-recognition-confusion.png', dpi=300)
    plt.close()

    # 3. Confidence Calibration
    plt.figure(figsize=(10, 6))
    df['conf_bin_mid'] = df['detected_confidence'].round(1)
    calib = df.groupby('conf_bin_mid', observed=True)['is_correct'].mean()
    plt.plot(calib.index, calib.values, marker='s', linestyle='-', label='Observed Accuracy')
    plt.plot([0, 1], [0, 1], 'k--', alpha=0.5, label='Perfect Calibration')
    plt.title('Confidence Calibration Curve', fontweight='bold')
    plt.xlabel('Detected Confidence')
    plt.ylabel('Actual Accuracy')
    plt.legend()
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(figures_dir / 'pattern-recognition-calibration.png', dpi=300)
    plt.close()

    print(f"\n✓ Visualizations saved to {figures_dir}/")

def main():
    print("="*80)
    print("STUDY H5-E PHASE 1: PATTERN RECOGNITION ANALYSIS")
    print("="*80)

    df = load_data()
    if df is None:
        return

    analyze_overall_accuracy(df)
    analyze_by_pattern_type(df)
    analyze_confusion_matrix(df)
    analyze_confidence(df)
    create_visualizations(df)

if __name__ == '__main__':
    main()
