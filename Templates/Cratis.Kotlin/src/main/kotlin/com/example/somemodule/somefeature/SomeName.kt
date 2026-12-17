// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

package com.example.somemodule.somefeature

import io.cratis.fundamentals.concepts.ConceptAs

/**
 * Represents the name of something in the domain.
 *
 * A concept wraps a single value. [value] implements the Fundamentals contract
 * that Arc and Chronicle both read, so the value flows through commands, events,
 * and read models alike.
 */
data class SomeName(private val name: String) : ConceptAs<String> {
    /** @return The wrapped name. */
    override fun value(): String = name
}
