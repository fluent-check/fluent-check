#!/usr/bin/env python3
"""
Warm Start Shrinking Analysis (Robust)

Investigates whether transferring knowledge from parent to child (Warm Start)
improves CI precision and maintains calibration compared to Cold Start,
specifically evaluating robust strategies (Capped) against naive Linear transfer.

Metrics:
- Coverage (Target: >= 90%)
- CI Width (Lower is better)

Variables:
- Scenario: Subset (Shift) vs Scaled (No Shift)
- Strategy: Cold, Linear, Capped
- Parent Budget: Strength of prior
- Child Budget: Amount of new evidence (recovery)
"""

import pandas as pd
import matplotlib.pyplot as plt
import seaborn as sns
import numpy as np

from base import AnalysisBase
from stats import wilson_score_interval
from viz import save_figure


class WarmStartAnalysis(AnalysisBase):
    """Analysis of robust warm start shrinking."""

    @property
    def name(self) -> str:
        return "Warm Start Shrinking Analysis"

    @property
    def csv_filename(self) -> str:
        return "warm-start-shrinking.csv"

    def analyze(self) -> None:
        """Perform the analysis."""
        # Create composite label for strategy
        self.df['strategy_label'] = self.df.apply(
            lambda x: f"{x['strategy']}" if x['strategy'] == 'Cold' 
            else f"{x['strategy']} {x['strategy_param']}", axis=1
        )
        
        self._analyze_coverage_failure()
        self._analyze_recovery()
        self._create_faceted_visualization()

    def _analyze_coverage_failure(self) -> None:
        """Analyze where coverage fails (Subset scenario with High Parent Budget)."""
        self.print_section("CRITICAL FAILURE ANALYSIS (Subset Scenario)")
        
        # Focus on the most dangerous case: Subset scenario, Strong Prior, Immediate measurement (Child Budget 0)
        subset = self.df[
            (self.df['scenario'] == 'subset') & 
            (self.df['parent_budget'] == 200) & 
            (self.df['child_budget'] == 0)
        ]
        
        summary = subset.groupby('strategy_label').apply(
            lambda x: pd.Series({
                'coverage': x['true_in_ci'].mean(),
                'width': x['ci_width'].mean(),
                'count': len(x)
            })
        ).sort_values('coverage')
        
        print("Coverage at Child Budget 0 (Immediate) with Strong Prior (N=200):")
        print(summary)
        print("\nObservation: Linear transfer should fail here. Capped should survive.")

    def _analyze_recovery(self) -> None:
        """Analyze how quickly strategies recover calibration."""
        self.print_section("RECOVERY ANALYSIS")
        
        # Look at Subset scenario recovery
        subset = self.df[
            (self.df['scenario'] == 'subset') & 
            (self.df['parent_budget'] == 200)
        ]
        
        summary = subset.groupby(['strategy_label', 'child_budget'])['true_in_ci'].mean().unstack()
        print("Coverage Recovery by Child Budget (Scenario: Subset, Parent: 200):")
        print(summary)

    def _create_faceted_visualization(self) -> None:
        """Create faceted plots: Rows=Scenario, Cols=ParentBudget."""
        # We want to show Coverage (y) vs Child Budget (x) for each Strategy (hue)
        
        # Filter to relevant strategies for clarity if needed, or plot all
        data = self.df.copy()
        
        # Setup grid: Rows = Scenario, Cols = Parent Budget
        g = sns.FacetGrid(data, row="scenario", col="parent_budget", hue="strategy_label", 
                          height=3.5, aspect=1.3, margin_titles=True)
        
        # Map Coverage Plot
        # We need custom aggregation because 'true_in_ci' is boolean
        def plot_coverage(x, y, **kwargs):
            # Calculate mean and CI for the binary variable
            # x is child_budget, y is true_in_ci
            data_slice = pd.DataFrame({'x': x, 'y': y})
            grouped = data_slice.groupby('x')['y'].agg(['mean', 'count', 'sum'])
            
            x_vals = grouped.index
            means = grouped['mean']
            
            # Wilson intervals
            cis = [wilson_score_interval(int(r['sum']), int(r['count'])) for _, r in grouped.iterrows()]
            yerr_lo = [max(0, m - c[0]) for m, c in zip(means, cis)]
            yerr_hi = [max(0, c[1] - m) for m, c in zip(means, cis)]
            
            plt.errorbar(x_vals, means, yerr=[yerr_lo, yerr_hi], 
                         marker='o', capsize=3, alpha=0.8, **kwargs)

        g.map(plot_coverage, "child_budget", "true_in_ci")
        
        # Add target line
        for ax in g.axes.flat:
            ax.axhline(0.90, color='red', linestyle='--', alpha=0.5)
            ax.set_ylim(-0.05, 1.05)
        
        g.add_legend(title="Strategy")
        g.set_axis_labels("Child Budget (Samples)", "Coverage")
        g.fig.subplots_adjust(top=0.9)
        g.fig.suptitle("Coverage vs Recovery Time by Scenario & Prior Strength")
        
        save_figure(g.fig, self.get_output_path("warm-start-coverage.png"))
        
        # ---------------------------------------------------------
        # Plot 2: Efficiency (CI Width) in the "Safe" Scenario (Scaled)
        # ---------------------------------------------------------
        # We want to see if Warm Start actually helps when it's supposed to.
        
        scaled_data = data[data['scenario'] == 'scaled']
        
        g2 = sns.FacetGrid(scaled_data, col="parent_budget", hue="strategy_label",
                           height=4, aspect=1.2)
        
        g2.map(sns.lineplot, "child_budget", "ci_width", marker="o")
        
        g2.add_legend(title="Strategy")
        g2.set_axis_labels("Child Budget (Samples)", "CI Width (Median)")
        g2.fig.subplots_adjust(top=0.85)
        g2.fig.suptitle("Efficiency (CI Width) in 'Scaled' Scenario (No Shift)")
        
        save_figure(g2.fig, self.get_output_path("warm-start-efficiency.png"))


def main():
    analysis = WarmStartAnalysis()
    analysis.run()


if __name__ == "__main__":
    main()