# Example calculations

Choose **Examples → Calculations** in [GLC Visual](https://jeffrau.ca/glc-visual/), select a card and choose **Plan calculation → Run**. Every model, measurement and order is editable. You can change the plotted quantity in Results.

The examples use Automatic and modest orders for exploration. Check successive orders and approximants before drawing conclusions near $\lambda=1$ or at low temperatures. The material examples illustrate field and reference choices. The neutron spectra show the one-particle contribution.

## Ising expansions

**Square Néel state · order 6**
Start with the dispersion, then select **Expectation · ms** and **Susceptibility · ms**. The same spin operator, weighted $+1,-1$ on the two sublattices, gives both the staggered moment and its response. Use **Edit path** to explore another path without repeating the expansion. A residual finite-order gap at the ordering vector can be a truncation effect.

**Triangular antiferromagnet · order 5**
Select **Expectation · m120**. Each site has its own matrix for $\hat{\mathbf n}_i\cdot\mathbf S_i$. The three reference directions sum to zero, yet the local projection starts at $1/2$. This measures the $120^\circ$ order directly.

**Square $J_1$–$J_2$ stripes · order 4**
Select **Expectation · Cy** to see $\mathbf S_i\cdot\mathbf S_j$ along a stripe. For a second run, select only the two $J_{1b}$ bonds across the stripes in the bond operator. Compare the two series in History. Their zeroth-order terms have opposite signs.

**Alternating spin chain · order 8**
The two sites carry $S=1/2$ and $S=1$. The easy-axis exchange has $J_{xx}=J_{yy}=0.4$ and $J_{zz}=1$ meV. Inspect the two branches and switch to **Expectation · ms** to see how the staggered moment changes.

**K₂IrCl₆ · order 4**
Inspect the four-site type-III magnetic cell. The auxiliary field is $1$ meV along each local axis. Change it and compare the dispersion at fixed order. The term vanishes from the Hamiltonian at $\lambda=1$, while the truncated series can retain a dependence on it.

## High-field expansions

**Transverse-field Ising chain · order 8**
The exchange is $-S_i^x S_{i+1}^x$ in meV and the Zeeman splitting is $0.75$ meV. At $\lambda=1$, the band runs from $0.25$ meV at $q=0$ to $1.25$ meV at $q=1/2$. Change the order and inspect the middle of the band as well as the endpoints.

**Honeycomb ferromagnet · order 3**
The one-particle $S^{xx}(\mathbf q,\omega)$ signal has two modes at $K$. Set the second-neighbour DM component $D_2^z$ from $0.3$ meV to zero and run again. Check whether the two energies at $K$ meet at $2.5$ meV. Switch to **Dispersion** to see branches with vanishing weight.

**Honeycomb Kitaev model · order 4**
In the $[111]$ field, compare the **Unpolarized neutrons** signal at $M$ and $M'$ with the dispersion. The energies agree at those points, while the intensity shifts between the branches. At exactly $\mathbf Q=0$ the neutron projection has no defined direction.

**Yb₂Ti₂O₇ · order 3**
An $8$ T field along $[001]$ acts through four local $g$ tensors. Compare the weights at the nonzero reciprocal lattice points on the supplied path. Toggle **Yb³⁺ form factor** and watch the weights change at fixed energy. The factor applies to all four sites.

**Canted square antiferromagnet · order 4**
Open **Reference fields** and inspect the two tilted directions. The independent reference splitting is $6$ meV. The physical Hamiltonian has a uniform $7.2$ meV splitting along $z$. Select **Expectation · mz** to follow the longitudinal magnetization from the reference value of $0.9$.

## High-temperature expansions

**Square Heisenberg model · order 8**
This is the same nearest-neighbour $S=1/2$ Hamiltonian as the square Néel example in a one-site cell. Compare the heat capacity and uniform susceptibility, then inspect the Padé table. Check the spread among nearby approximants as you decrease temperature.

**Kagome antiferromagnet · order 6**
Choose **Covariance · mz** at $q_1$ through $q_4$. These are $\Gamma$, $K$, $M$ and $\Gamma'$ in the fractional basis of this cell, respectively $(0,0)$, $(2/3,1/3)$, $(1/2,0)$ and $(1,0)$. Compare the first correction to the common infinite-temperature value of $1/4$.

**Spin-1 chain · order 6**
Compare **Susceptibility · mz** and **Susceptibility · Qzz**. The on-site matrix for $Q_{zz}=(S^z)^2-2/3$ distinguishes the $m_z=0$ state from both $m_z=\pm1$ states. Only the two diagonal response channels are requested.

**Classical spin ice · order 6**
The four pyrochlore sites have local $\langle111\rangle$ Ising axes. Inspect the axes in **Sites**, then look at the susceptibility and entropy. The high-temperature entropy starts at $\ln 2$ per site. The local axes constrain classical spins throughout the thermal trace.
