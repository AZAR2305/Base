// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice Test double for a Coinbase B20 tokenized stock (unit tests only — never deployed): an ERC-20 that exposes the
///         WAD-scaled `multiplier()` the real precompile does, so corporate actions can be simulated.
contract MockB20 is ERC20, Ownable {
    uint256 public multiplier = 1e18;

    event MultiplierSet(uint256 multiplier);

    constructor(address owner_, string memory name_, string memory symbol_) ERC20(name_, symbol_) Ownable(owner_) {}

    function setMultiplier(uint256 m) external onlyOwner {
        multiplier = m;
        emit MultiplierSet(m);
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }
}
