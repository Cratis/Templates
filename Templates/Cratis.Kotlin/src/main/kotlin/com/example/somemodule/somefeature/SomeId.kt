// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

package com.example.somemodule.somefeature

import io.cratis.fundamentals.concepts.ConceptAs
import java.util.UUID

/**
 * Represents the unique identifier of something in the domain.
 *
 * A concept wraps a single value. [value] implements the Fundamentals contract
 * that Arc and Chronicle both read, so the value flows through commands, events,
 * and read models alike.
 */
data class SomeId(private val id: String) : ConceptAs<String> {
    /** @return The wrapped unique identifier. */
    override fun value(): String = id

    /**
     * Creates a new unique [SomeId].
     * @return A new unique identifier.
     */
    companion object {
        /**
         * Creates a new unique [SomeId].
         * @return A new unique identifier.
         */
        fun new(): SomeId = SomeId(UUID.randomUUID().toString())
    }
}
